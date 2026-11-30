import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { getClaudeProfileRouter } from '../claude-accounts/profiles/routing/claude-profile-installed-router'
import { getSystemCodexHomePath } from '../codex/configuration/homes/codex-home-paths'
import {
  noteAccountExhausted,
  workerAccountCandidates
} from '../runtime/orchestration/worker-accounts/worker-account-candidates'
import { pickWorkerAccount } from '../runtime/orchestration/worker-accounts/worker-account-pick'
import {
  hostIsPresentAs,
  hostMayRelayNow
} from '../runtime/orchestration/worker-accounts/worker-account-trust'
import { WORKER_ACCOUNT_SPREAD } from '../../shared/orchestration/worker-accounts/worker-account-grant'
import { ModelRelayAccounting } from './model-relay-accounting'
import { hostGitReadScope, relayReadScopeOfCheckout } from './model-relay-host-git'
import { loadModelRelayUsage, saveModelRelayUsage } from './model-relay-usage-store'
import { addRelayUsageDay, relayUsageDay, relayUsageOrigin } from './model-relay-usage-daily'
import { deleteStoredRelayLaunches, modelRelayLaunchStore } from './model-relay-launch-store'
import type { ModelRelayAccountHome } from './model-relay-credentials'
import { ModelRelayLaunchTokens, type ModelRelayLaunch } from './model-relay-launch-tokens'
import type { ModelRelayAgent } from './model-relay-routes'
import {
  startModelRelayServer,
  type ModelRelayServer,
  type ModelRelayServerDeps
} from './model-relay-server'

/** `host:port[,host:port]` the relay listens on: the tailnet and the LAN address. Unset: no relay. */
export const MODEL_RELAY_LISTEN_ENV = 'ORCA_MODEL_RELAY_LISTEN'
/** Set when the coordinator's own agents also go through the relay: then it alone refreshes logins. */
export const MODEL_RELAY_OWNS_REFRESH_ENV = 'ORCA_MODEL_RELAY_OWNS_REFRESH'

/** Paths of the relay's server certificate, its key and the CA its hosts' client certificates
 *  chain to: all three turn on mutual TLS; none leaves plain HTTP (tailnet only). */
export const MODEL_RELAY_TLS_ENV = {
  cert: 'ORCA_MODEL_RELAY_TLS_CERT',
  key: 'ORCA_MODEL_RELAY_TLS_KEY',
  clientCa: 'ORCA_MODEL_RELAY_TLS_CLIENT_CA'
} as const

/** Mutual TLS from the environment; throws when only some of the three are set. */
export async function modelRelayTls(
  env: NodeJS.ProcessEnv
): Promise<{ cert: Buffer; key: Buffer; clientCa: Buffer } | undefined> {
  const paths = Object.values(MODEL_RELAY_TLS_ENV).map((name) => env[name]?.trim() ?? '')
  if (paths.every((path) => path === '')) {
    return undefined
  }
  if (paths.some((path) => path === '')) {
    throw new Error('The relay needs all of its TLS certificate, key and client CA, or none.')
  }
  const [cert, key, clientCa] = await Promise.all(paths.map((path) => readFile(path)))
  return { cert, key, clientCa }
}

// A wildcard would expose the relay on every interface; it must name the tailnet or LAN address.
const WILDCARD_HOSTS = new Set(['0.0.0.0', '::', ''])

type RelayRuntime = Pick<
  OrcaRuntimeService,
  'getAccountsSnapshot' | 'requireStore' | 'getOrchestrationDb'
>

export type ActiveModelRelay = {
  servers: readonly ModelRelayServer[]
  /** The address handed to hosts: the first listen address (the tailnet one) until placement's
   *  registry says which address each host reaches. */
  url: string
  tokens: ModelRelayLaunchTokens
  accounting: ModelRelayAccounting
}

let active: ActiveModelRelay | null = null

/** Before a host is handed a relay grant: its relay address, and its client certificate made
 *  current; a refusal when it cannot have one. */
export type RelayHostPreparation = (
  environmentId: string,
  peerFingerprint: string
) => Promise<{ relayUrl: string } | { refused: string }>

// Until the host registry installs its own, every host gets the relay's first address as it is.
let prepareRelayHost: RelayHostPreparation | null = null

export function installRelayHostPreparation(prepare: RelayHostPreparation | null): void {
  prepareRelayHost = prepare
}

export async function relayHostAddress(
  environmentId: string,
  peerFingerprint: string
): Promise<{ relayUrl: string } | { refused: string }> {
  if (!active) {
    return { refused: 'The relay is not running.' }
  }
  return prepareRelayHost
    ? prepareRelayHost(environmentId, peerFingerprint)
    : { relayUrl: active.url }
}

/** The running relay, for launches that issue tokens and for usage reads; null when it is off. */
export function getModelRelay(): ActiveModelRelay | null {
  return active
}

export function parseModelRelayListen(
  value: string | undefined
): { host: string; port: number } | null {
  const match = value?.trim().match(/^(\[[0-9a-fA-F:]+\]|[0-9a-zA-Z.-]+):(\d{1,5})$/)
  const port = match ? Number(match[2]) : Number.NaN
  const host = match ? match[1].replace(/^\[|\]$/g, '') : ''
  if (!match || WILDCARD_HOSTS.has(host) || !Number.isInteger(port) || port < 1 || port > 65_535) {
    return null
  }
  return { host, port }
}

/** `ORCA_MODEL_RELAY_LISTEN` as a comma-separated list (tailnet and LAN); null if any is invalid. */
export function parseModelRelayListenList(
  value: string | undefined
): { host: string; port: number }[] | null {
  const entries = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const parsed = entries.map((entry) => parseModelRelayListen(entry))
  return parsed.length > 0 && parsed.every((entry) => entry !== null)
    ? parsed.filter((entry): entry is { host: string; port: number } => entry !== null)
    : null
}

/** Where an account's login lives on this coordinator; null System default means the CLI's own. */
export function modelRelayAccountHome(
  runtime: Pick<OrcaRuntimeService, 'requireStore'>,
  agent: ModelRelayAgent,
  accountId: string | null
): ModelRelayAccountHome | null {
  if (agent === 'claude') {
    const router = getClaudeProfileRouter()
    if (!router) {
      return null
    }
    if (accountId === null || router.coveredBySystemDefault(accountId)) {
      return { agent, accountId, home: router.systemDefaultHome() }
    }
    return router.savedAccount(accountId)
      ? { agent, accountId, home: router.accountHome(accountId) }
      : null
  }
  if (accountId === null) {
    return { agent, accountId, home: getSystemCodexHomePath() }
  }
  const account = runtime
    .requireStore()
    .getSettings()
    .codexManagedAccounts?.find((saved) => saved.id === accountId)
  return account && account.managedHomeRuntime !== 'wsl'
    ? { agent, accountId, home: account.managedHomePath }
    : null
}

/** On a usage limit: the saved account with the most usage left by this coordinator's readings. */
async function nextRelayAccount(
  runtime: RelayRuntime,
  launch: ModelRelayLaunch,
  resetsAt: number | null
): Promise<string | undefined> {
  if (launch.accountId === null || launch.agent === 'job') {
    return undefined
  }
  noteAccountExhausted(launch.accountId, resetsAt)
  const snapshot = await runtime.getAccountsSnapshot()
  const allowed = launch.mayUseAccounts
  const candidates = workerAccountCandidates(snapshot, launch.agent, () => false).filter(
    (candidate) => allowed === 'any' || allowed.includes(candidate.accountId)
  )
  const pick = pickWorkerAccount(WORKER_ACCOUNT_SPREAD, candidates)
  // A pick that only waits on a reset, or the same account, leaves the limit to the agent.
  return pick.kind === 'account' &&
    pick.exhaustedUntil === undefined &&
    pick.accountId !== launch.accountId
    ? pick.accountId
    : undefined
}

const LOGIN_WAITING_WARNING_MS = 30 * 60_000

/** Says, once per account per half hour, that remote work waits on a login only a refresh revives. */
function loginWaitingWarning(): (account: ModelRelayAccountHome) => void {
  const warned = new Map<string, number>()
  return (account) => {
    const key = `${account.agent}\n${account.accountId ?? ''}`
    const now = Date.now()
    if (now - (warned.get(key) ?? 0) < LOGIN_WAITING_WARNING_MS) {
      return
    }
    warned.set(key, now)
    console.warn(
      `[model-relay] the ${account.agent} login of account ${account.accountId ?? 'System default'} expired; remote work on it waits until an agent on this computer renews it`
    )
  }
}

/** Starts the relay when the coordinator is configured for it; returns its stop, or null. */
export async function startModelRelayFromEnvironment(
  runtime: RelayRuntime,
  env: NodeJS.ProcessEnv = process.env
): Promise<(() => Promise<void>) | null> {
  const listen = parseModelRelayListenList(env[MODEL_RELAY_LISTEN_ENV])
  if (!listen || active) {
    return null
  }
  if (process.platform === 'darwin') {
    // There Claude keeps its login in the Keychain, which the relay does not read.
    console.warn(
      '[model-relay] not started: a macOS coordinator keeps Claude logins in the Keychain'
    )
    return null
  }
  const db = runtime.getOrchestrationDb()
  const tokens = new ModelRelayLaunchTokens(modelRelayLaunchStore(db))
  const saved = loadModelRelayUsage(db)
  // Limits seen before a restart still hold back their accounts until they reset.
  for (const row of saved) {
    if (row.accountId !== null && row.limitedUntil !== null && row.limitedUntil > Date.now()) {
      noteAccountExhausted(row.accountId, row.limitedUntil)
    }
  }
  const accounting = new ModelRelayAccounting(
    saved,
    (row) => saveModelRelayUsage(db, row),
    (request) =>
      addRelayUsageDay(db, {
        day: relayUsageDay(request.at),
        agent: request.agent,
        accountId: request.accountId ?? '',
        origin: relayUsageOrigin(request.grantId),
        requests: 1,
        ...request.counts,
        limited: request.limited ? 1 : 0
      })
  )
  const tls = await modelRelayTls(env)
  const deps: ModelRelayServerDeps = {
    gitMirrorRoot: join(getAppEnvironment().getPath('userData'), 'model-relay-git'),
    ...(tls ? { tls } : {}),
    tokens,
    accounting,
    ownsRefresh: env[MODEL_RELAY_OWNS_REFRESH_ENV] === '1',
    accountHome: (agent, accountId) => modelRelayAccountHome(runtime, agent, accountId),
    onUsageLimit: (launch, resetsAt) => nextRelayAccount(runtime, launch, resetsAt),
    // Checked on every request: a host whose trust dropped, or that left or was lost, stops at once.
    // A job token uses no account, so a host without account trust may still fetch its job's code.
    launchAllowed: (launch) =>
      launch.environmentId === null ||
      (launch.agent === 'job'
        ? launch.peerFingerprint !== null &&
          hostIsPresentAs(launch.environmentId, launch.peerFingerprint)
        : launch.peerFingerprint === null ||
          hostMayRelayNow(launch.environmentId, launch.peerFingerprint)),
    hostGitReadScope,
    onLoginWaiting: loginWaitingWarning(),
    log: (line) => console.info('[model-relay]', line)
  }
  // One server per address (tailnet for paired machines, LAN for pods), one set of tokens.
  const started = await Promise.allSettled(
    listen.map((address) => startModelRelayServer(address, deps))
  )
  const servers = started.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []))
  const failed = started.find((result) => result.status === 'rejected')
  if (failed) {
    // All or none: a relay on only some of its addresses would leave some hosts unanswered.
    await Promise.all(servers.map((server) => server.close()))
    throw failed.reason
  }
  active = { servers, url: servers[0].url, tokens, accounting }
  console.info('[model-relay] listening', servers.map((server) => server.url).join(', '))
  return async () => {
    active = null
    await Promise.all(servers.map((server) => server.close()))
  }
}

/** A removed host's launches end, whether or not the relay runs right now. */
export function revokeRelayLaunchesOfEnvironment(
  runtime: Pick<OrcaRuntimeService, 'getOrchestrationDb'>,
  environmentId: string
): number {
  return active
    ? active.tokens.revokeEnvironment(environmentId)
    : deleteStoredRelayLaunches(runtime.getOrchestrationDb(), { environmentId })
}

/** The worker's branch for its relay launches: a git push from it may update only that branch.
 *  Called once the host reports the worktree's branch (a start receipt, or a move's restoredBranch). */
export function bindRelayLaunchBranch(
  grantIds: readonly string[],
  branch: string,
  owner: { dispatchId: string; taskId: string } | null = null
): number {
  const relay = active
  return relay
    ? grantIds.reduce(
        (bound, grantId) => bound + relay.tokens.bindBranch(grantId, branch, owner),
        0
      )
    : 0
}

/**
 * A relay token for one command job on a host (job-start): fetches of the job's project and package
 * downloads only, no model, no account, no push. `repo` is this coordinator's checkout the job's
 * repository is linked to; null gives package downloads only. Revoked when the job ends.
 */
export async function issueRelayJobToken(params: {
  environmentId: string
  peerFingerprint: string
  jobId: string
  repo: string | null
}): Promise<{ token: string; relayUrl: string } | { refused: string }> {
  const relay = active
  if (!relay) {
    return { refused: 'The relay is not running.' }
  }
  const git = params.repo ? await relayReadScopeOfCheckout(params.repo) : null
  const address = await relayHostAddress(params.environmentId, params.peerFingerprint)
  if ('refused' in address) {
    return address
  }
  const token = relay.tokens.issue({
    agent: 'job',
    accountId: null,
    environmentId: params.environmentId,
    dispatchId: null,
    grantId: relayJobGrantId(params.jobId),
    peerFingerprint: params.peerFingerprint,
    mayUseAccounts: [],
    git
  })
  return { token, relayUrl: address.relayUrl }
}

function relayJobGrantId(jobId: string): string {
  return `job:${jobId}`
}

export function revokeRelayJobToken(jobId: string): number {
  return active?.tokens.revokeGrant(relayJobGrantId(jobId)) ?? 0
}
