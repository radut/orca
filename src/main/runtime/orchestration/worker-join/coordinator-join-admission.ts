import { randomBytes } from 'node:crypto'
import {
  encodePairingOffer,
  parsePairingCode
} from '../../../../shared/remote-runtime/pairing/pairing'
import type { PairingOffer } from '../../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { JoinLinkSummary } from '../../../../shared/orchestration/worker-join/worker-join-contract'
import { workerTunnelEndpoint } from '../../../../shared/remote-runtime/requests/remote-runtime-tunnel-dialer'
import {
  addEnvironmentFromPairingCode,
  removeEnvironment,
  resolveEnvironmentPairingOffer
} from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { WORKER_JOIN_ERROR_CODES as CODES } from '../../../../shared/orchestration/worker-join/worker-join-methods'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationDb } from '../db/orchestration-db'
import { writeHostSettings } from '../db/hosts/host-registry-store'
import { poolMode } from '../../../../shared/orchestration/worker-join/pool-on-demand-settings'
import { POOL_MANAGER_LABEL } from './pool-manager/pool-manager-role'
import { isPoolManagerHost } from './pool-manager/pool-manager-hosts'
import { getJoinablePool } from '../db/hosts/joinable-pool-store'
import { ensureHostLeases } from '../hosts/host-liveness-hooks'
import { checkJoinLink, releaseJoinLink, consumeJoinLink } from './join-link-store'
import {
  activeMemberByInstallation,
  countActiveMembers,
  insertJoinedWorker,
  isInstallationRetired,
  resumeJoinedWorker,
  forgetReplacedWorker,
  activePoolMembers
} from './joined-worker-store'
import { hashSecret, randomToken } from './worker-join-secrets'
import type { TunnelAdmission, TunnelAdmitter } from './coordinator-worker-tunnels'
import type { HelloPayloadValue } from './worker-tunnel-handshake'

/** The port in a tunnel endpoint is never dialed; it only keeps the URL well-formed. */
const TUNNEL_ENDPOINT_PORT = 6768

export type JoinRuntime = Pick<
  OrcaRuntimeService,
  'getOrchestrationDb' | 'resolveOrchestrationWorkerServer'
>

type JoinHello = Extract<HelloPayloadValue, { mode: 'join' }>

export function createJoinAdmitter(
  runtime: JoinRuntime,
  userDataPath: () => string,
  isConnected: (tunnelId: string) => boolean
): TunnelAdmitter {
  return async (hello, attach) => {
    if (hello.mode === 'resume') {
      const worker = resumeJoinedWorker(
        runtime.getOrchestrationDb(),
        hello.environmentId,
        hello.credential
      )
      return worker
        ? { ok: true, tunnelId: worker.tunnelId, environmentId: worker.environmentId }
        : { ok: false, code: CODES.linkInvalid }
    }
    // A join only claims its installation id: it may replace a member that is gone, never a live one.
    const previous = activeMemberByInstallation(
      runtime.getOrchestrationDb(),
      hello.facts.installationId
    )
    if (previous && isConnected(previous.tunnelId)) {
      return { ok: false, code: CODES.installationActive }
    }
    return admitJoin(runtime, userDataPath(), hello, attach, isConnected)
  }
}

type PoolSettings = {
  pool: string | null
  accepts: ('light' | 'heavy')[]
  labels: Record<string, string>
  maxWorkers: number | null
  /** Counted as its own old seat; holds only once the pairing proves the same runtime. */
  rejoinSeat?: { maxMembers: number }
  /** On temporary disk, the same pod restarted empty: its old, disconnected member, whose seat it takes. */
  staleMember?: { environmentId: string; tunnelId: string }
  /** The pool's manager: takes no work and no trust; its earlier, disconnected rows are forgotten. */
  manager?: { replaces: string[] }
}

// Joins still pairing hold their seat, so concurrent joins through one pool link cannot overfill it.
const pendingSeats = new Map<string, number>()

function reserveSeat(pool: string | null): () => void {
  if (pool === null) {
    return () => undefined
  }
  pendingSeats.set(pool, (pendingSeats.get(pool) ?? 0) + 1)
  return () => {
    const left = (pendingSeats.get(pool) ?? 1) - 1
    if (left > 0) {
      pendingSeats.set(pool, left)
    } else {
      pendingSeats.delete(pool)
    }
  }
}

/** Seats and settings for a pool link; a refusal code when the pool is gone or full. */
function poolSettings(
  runtime: JoinRuntime,
  pool: string | null,
  hello: JoinHello,
  isConnected: (tunnelId: string) => boolean
): PoolSettings | string {
  const { installationId } = hello.facts
  if (pool === null) {
    return { pool: null, accepts: ['light', 'heavy'], labels: {}, maxWorkers: null }
  }
  const db = runtime.getOrchestrationDb()
  const declared = getJoinablePool(db, pool)
  if (!declared) {
    return CODES.poolUnknown
  }
  const onDemand = poolMode(declared) === 'on-demand'
  if (hello.facts.role === 'pool-manager') {
    if (!onDemand) {
      return CODES.poolNotOnDemand
    }
    const managers = activePoolMembers(db, pool).filter((w) =>
      isPoolManagerHost(db, w.environmentId)
    )
    if (managers.some((w) => isConnected(w.tunnelId) && w.installationId !== installationId)) {
      return CODES.installationActive
    }
    return {
      pool,
      accepts: [],
      labels: { [POOL_MANAGER_LABEL]: pool },
      maxWorkers: null,
      manager: { replaces: managers.map((w) => w.environmentId) }
    }
  }
  if (onDemand) {
    // Its manager caps the pods it makes; rows of deleted pods do not hold seats.
    return {
      pool,
      accepts: declared.accepts,
      labels: { ...declared.labels, pool },
      maxWorkers: 1
    }
  }
  const stale =
    declared.persistentStorage === false
      ? activePoolMembers(db, pool).find(
          (w) =>
            w.name === hello.facts.name &&
            w.installationId !== installationId &&
            !isConnected(w.tunnelId)
        )
      : undefined
  const rejoining = activeMemberByInstallation(db, installationId)?.pool === pool || stale ? 1 : 0
  const pending = pendingSeats.get(pool) ?? 0
  if (countActiveMembers(db, pool) + pending - rejoining >= declared.maxMembers) {
    return CODES.poolFull
  }
  return {
    pool,
    accepts: declared.accepts,
    labels: { ...declared.labels, pool },
    maxWorkers: declared.memberMaxWorkers,
    ...(rejoining ? { rejoinSeat: { maxMembers: declared.maxMembers } } : {}),
    ...(stale
      ? { staleMember: { environmentId: stale.environmentId, tunnelId: stale.tunnelId } }
      : {})
  }
}

/** A seat counted as a rejoin, now without that discount: this join's own reservation aside. */
function rejoinOverfills(db: OrchestrationDb, settings: PoolSettings): boolean {
  if (!settings.pool || !settings.rejoinSeat) {
    return false
  }
  const others = (pendingSeats.get(settings.pool) ?? 1) - 1
  return countActiveMembers(db, settings.pool) + others >= settings.rejoinSeat.maxMembers
}

async function pinnedKeyOf(userDataPath: string, environmentId: string): Promise<string | null> {
  try {
    return (await resolveEnvironmentPairingOffer(userDataPath, environmentId)).publicKeyB64
  } catch {
    return null
  }
}

async function admitJoin(
  runtime: JoinRuntime,
  userDataPath: string,
  hello: JoinHello,
  attach: (tunnelId: string) => () => void,
  isConnected: (tunnelId: string) => boolean
): Promise<TunnelAdmission> {
  const db = runtime.getOrchestrationDb()
  const check = checkJoinLink(db, hello.tokenId, hello.secret)
  if (!check.ok) {
    return { ok: false, code: check.code }
  }
  if (isInstallationRetired(db, hello.facts.installationId)) {
    return { ok: false, code: CODES.installationRetired }
  }
  const settings = poolSettings(runtime, check.link.pool, hello, isConnected)
  if (typeof settings === 'string') {
    return { ok: false, code: settings }
  }
  const offer = parsePairingCode(hello.pairingCode)
  if (!offer || offer.scope === 'mobile') {
    return { ok: false, code: CODES.linkInvalid }
  }
  if (!consumeJoinLink(db, check.link.id)) {
    return { ok: false, code: CODES.linkUsed }
  }
  // Synchronous with the seat count above: no await in between.
  const releaseSeat = reserveSeat(settings.pool)
  try {
    return await pairJoin(runtime, userDataPath, hello, attach, {
      link: check.link,
      settings,
      offer,
      isConnected
    })
  } finally {
    releaseSeat()
  }
}

async function pairJoin(
  runtime: JoinRuntime,
  userDataPath: string,
  hello: JoinHello,
  attach: (tunnelId: string) => () => void,
  {
    link,
    settings,
    offer,
    isConnected
  }: {
    link: JoinLinkSummary
    settings: PoolSettings
    offer: PairingOffer
    isConnected: (tunnelId: string) => boolean
  }
): Promise<TunnelAdmission> {
  const db = runtime.getOrchestrationDb()
  // Lower-case hex: the id becomes a hostname label, which URLs lower-case.
  const tunnelId = randomBytes(12).toString('hex')
  const detach = attach(tunnelId)
  let environmentId: string | null = null
  try {
    const environment = await addEnvironmentFromPairingCode(userDataPath, {
      name: `${hello.facts.name.slice(0, 48)}-${tunnelId.slice(0, 4)}`,
      pairingCode: encodePairingOffer({
        ...offer,
        endpoint: workerTunnelEndpoint(tunnelId, TUNNEL_ENDPOINT_PORT)
      })
    })
    environmentId = environment.id
    // Proves the pairing answers through the tunnel and gives the pinned fingerprint.
    const server = await runtime.resolveOrchestrationWorkerServer(environmentId)
    const previous = activeMemberByInstallation(db, hello.facts.installationId)
    // Only the same runtime (its pairing key, proven by the pairing above) takes its old place.
    const replaces =
      previous !== null &&
      (await pinnedKeyOf(userDataPath, previous.environmentId)) === offer.publicKeyB64
    if (replaces) {
      forgetReplacedWorker(db, previous.environmentId)
    } else if (settings.staleMember && !isConnected(settings.staleMember.tunnelId)) {
      // Still gone after pairing: its seat is this pod's. Forgotten, not retired, so a member wrongly
      // taken for gone may join again; its old server is found lost and its work resumes elsewhere.
      forgetReplacedWorker(db, settings.staleMember.environmentId)
    }
    // A restarted manager starts on empty disk: its earlier rows and pairings go.
    for (const old of settings.manager?.replaces ?? []) {
      if (old !== previous?.environmentId && forgetReplacedWorker(db, old)) {
        await removeEnvironment(userDataPath, old).catch(() => undefined)
      }
    }
    if (!replaces && rejoinOverfills(db, settings)) {
      // A borrowed installation id gets no seat discount.
      throw new JoinRefusal(CODES.poolFull)
    }
    const credential = randomToken(32)
    insertJoinedWorker(db, {
      environmentId,
      tunnelId,
      name: hello.facts.name,
      installationId: hello.facts.installationId,
      machineKey: hello.facts.machineKey,
      pool: settings.pool,
      linkId: link.id,
      credentialHash: hashSecret(credential)
    })
    writeHostSettings(
      db,
      environmentId,
      {
        hostClass: settings.pool ? 'ephemeral' : 'server',
        accepts: settings.accepts,
        trust: settings.manager ? 'none' : link.trust,
        labels: settings.labels,
        maxWorkers: settings.maxWorkers
      },
      server.peerFingerprint
    )
    ensureHostLeases(runtime)
    return { ok: true, tunnelId, environmentId, credential }
  } catch (error) {
    detach()
    releaseJoinLink(db, link.id)
    if (environmentId) {
      await removeEnvironment(userDataPath, environmentId).catch(() => undefined)
    }
    if (error instanceof JoinRefusal) {
      return { ok: false, code: error.code }
    }
    throw error
  }
}

class JoinRefusal extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}
