import { randomBytes } from 'node:crypto'
import {
  encodePairingOffer,
  parsePairingCode
} from '../../../../shared/remote-runtime/pairing/pairing'
import { workerTunnelEndpoint } from '../../../../shared/remote-runtime/requests/remote-runtime-tunnel-dialer'
import {
  addEnvironmentFromPairingCode,
  removeEnvironment
} from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { WORKER_JOIN_ERROR_CODES as CODES } from '../../../../shared/orchestration/worker-join/worker-join-methods'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { writeHostSettings } from '../db/hosts/host-registry-store'
import { getJoinablePool } from '../db/hosts/joinable-pool-store'
import { ensureHostLeases } from '../hosts/host-liveness-hooks'
import { checkJoinLink, releaseJoinLink, consumeJoinLink } from './join-link-store'
import {
  activeMemberByInstallation,
  countActiveMembers,
  insertJoinedWorker,
  isInstallationRetired,
  resumeJoinedWorker,
  retireJoinedWorker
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
  userDataPath: () => string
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
    return admitJoin(runtime, userDataPath(), hello, attach)
  }
}

type PoolSettings = {
  pool: string | null
  accepts: ('light' | 'heavy')[]
  labels: Record<string, string>
  maxWorkers: number | null
}

/** Seats and settings for a pool link; a refusal code when the pool is gone or full. */
function poolSettings(
  runtime: JoinRuntime,
  pool: string | null,
  installationId: string
): PoolSettings | string {
  if (pool === null) {
    return { pool: null, accepts: ['light', 'heavy'], labels: {}, maxWorkers: null }
  }
  const db = runtime.getOrchestrationDb()
  const declared = getJoinablePool(db, pool)
  if (!declared) {
    return CODES.poolUnknown
  }
  const rejoining = activeMemberByInstallation(db, installationId)?.pool === pool ? 1 : 0
  if (countActiveMembers(db, pool) - rejoining >= declared.maxMembers) {
    return CODES.poolFull
  }
  return {
    pool,
    accepts: declared.accepts,
    labels: { ...declared.labels, pool },
    maxWorkers: declared.memberMaxWorkers
  }
}

async function admitJoin(
  runtime: JoinRuntime,
  userDataPath: string,
  hello: JoinHello,
  attach: (tunnelId: string) => () => void
): Promise<TunnelAdmission> {
  const db = runtime.getOrchestrationDb()
  const check = checkJoinLink(db, hello.tokenId, hello.secret)
  if (!check.ok) {
    return { ok: false, code: check.code }
  }
  if (isInstallationRetired(db, hello.facts.installationId)) {
    return { ok: false, code: CODES.installationRetired }
  }
  const settings = poolSettings(runtime, check.link.pool, hello.facts.installationId)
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
    if (previous) {
      retireJoinedWorker(db, previous.environmentId)
    }
    const credential = randomToken(32)
    insertJoinedWorker(db, {
      environmentId,
      tunnelId,
      name: hello.facts.name,
      installationId: hello.facts.installationId,
      machineKey: hello.facts.machineKey,
      pool: settings.pool,
      linkId: check.link.id,
      credentialHash: hashSecret(credential)
    })
    writeHostSettings(
      db,
      environmentId,
      {
        hostClass: settings.pool ? 'ephemeral' : 'server',
        accepts: settings.accepts,
        trust: check.link.trust,
        labels: settings.labels,
        maxWorkers: settings.maxWorkers
      },
      server.peerFingerprint
    )
    ensureHostLeases(runtime)
    return { ok: true, tunnelId, environmentId, credential }
  } catch (error) {
    detach()
    releaseJoinLink(db, check.link.id)
    if (environmentId) {
      await removeEnvironment(userDataPath, environmentId).catch(() => undefined)
    }
    throw error
  }
}
