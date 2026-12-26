import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stageCredentialFile } from '../../../credentials/credential-file-io'
import {
  CLAUDE_LAUNCH_ACCOUNT_PIN_ENV,
  CODEX_LAUNCH_ACCOUNT_PIN_ENV,
  LAUNCH_ACCOUNT_GRANT_ENV
} from '../../../../shared/agent-accounts/launch-account-pin'
import {
  credentialFitsAgent,
  type AccountGrantPutParamsValue,
  type WorkerAccountGrantRefValue
} from '../../../../shared/orchestration/worker-accounts/worker-account-grant'
import { OrchestrationError } from '../orchestration-error'
import { relayForwarderUrl } from '../../../model-relay/model-relay-host-forwarder'

/**
 * Logins a paired coordinator hands this host, one file per grant, private to this user and
 * outside every worktree. A restarted host relaunches its workers from them. Values are never
 * logged and never leave this directory except into the one launch that names them.
 */
const GRANTS_DIR = 'worker-account-grants'

function grantsRoot(userDataPath: string): string {
  return join(userDataPath, GRANTS_DIR)
}

/** A paired coordinator's own folders; one coordinator never reads another's logins or transcripts. */
function peerRoot(userDataPath: string, peer: string): string {
  return join(grantsRoot(userDataPath), 'peers', encodeURIComponent(peer))
}

/** One Claude folder for every Claude account a coordinator grants here: the token picks the
 *  account, and the shared transcripts let a worker resume after it moves to another account. */
export function workerClaudeHome(userDataPath: string, peer: string): string {
  return join(peerRoot(userDataPath, peer), 'claude-home')
}

/** A Codex home with no login, whose model calls all go to the coordinator's relay. */
export function workerRelayCodexHome(userDataPath: string, peer: string): string {
  return join(peerRoot(userDataPath, peer), 'codex-relay', 'home')
}

/** The env var a relayed Codex sends as its provider key: the launch's relay token. */
export const RELAY_CODEX_TOKEN_ENV = 'ORCA_MODEL_RELAY_TOKEN'

/**
 * Everything a relayed Codex needs so it calls nothing but the relay: its ChatGPT traffic, the
 * update check, analytics and the curated-plugin sync (a git clone) are the calls it makes on its own.
 */
async function writeRelayCodexConfig(home: string, relayUrl: string): Promise<void> {
  const config = [
    'model_provider = "orca-relay"',
    `chatgpt_base_url = "${relayUrl}/chatgpt"`,
    'check_for_update_on_startup = false',
    '[analytics]',
    'enabled = false',
    '[features]',
    'plugins = false',
    '[model_providers.orca-relay]',
    'name = "Orca relay"',
    `base_url = "${relayUrl}/chatgpt/codex"`,
    'wire_api = "responses"',
    `env_key = "${RELAY_CODEX_TOKEN_ENV}"`,
    'requires_openai_auth = false',
    ''
  ].join('\n')
  await mkdir(home, { recursive: true, mode: 0o700 })
  await writeFile(join(home, 'config.toml'), config, { mode: 0o600 })
}

/** A Codex login lives in its home's auth.json, so each granted Codex account has its own home. */
export function workerCodexHome(userDataPath: string, peer: string, accountId: string): string {
  return join(peerRoot(userDataPath, peer), 'codex', encodeURIComponent(accountId), 'home')
}

/** Grants live under their coordinator, so two coordinators can never collide on one id. */
export function peerGrantsDir(userDataPath: string, peer: string): string {
  return join(peerRoot(userDataPath, peer), 'grants')
}

export function grantFile(userDataPath: string, peer: string, grantId: string): string {
  return join(peerGrantsDir(userDataPath, peer), `${grantId}.json`)
}

/** The launch env's grant marker: the id and its coordinator, never the login itself. */
export function grantMarker(peer: string, grantId: string): string {
  return `${grantId}@${encodeURIComponent(peer)}`
}

export function parseGrantMarker(marker: string): { peer: string; grantId: string } | null {
  const match = /^([a-z0-9-]{8,64})@([A-Za-z0-9%._~-]{1,512})$/.exec(marker)
  if (!match) {
    return null
  }
  try {
    return { grantId: match[1], peer: decodeURIComponent(match[2]) }
  } catch {
    return null
  }
}

export function grantsPeersDir(userDataPath: string): string {
  return join(grantsRoot(userDataPath), 'peers')
}

export type StoredGrant = {
  grantId: string
  /** The paired coordinator that put it; only that coordinator's starts launch on it. */
  peer: string
  agent: AccountGrantPutParamsValue['agent']
  accountId: string
  label?: string
  /** A Claude setup token, or a relay launch token. */
  token?: string
  /** Set for a relay launch: the coordinator's relay the agent sends its model calls to. */
  relayUrl?: string
  /** Codex only: the coordinator's lease generation this login was handed out under. */
  epoch?: number
}

export async function putWorkerAccountGrant(
  userDataPath: string,
  params: AccountGrantPutParamsValue,
  peer: string
): Promise<{ grantId: string }> {
  const { credential } = params
  if (!credentialFitsAgent(params.agent, credential)) {
    throw new OrchestrationError(
      'invalid_argument',
      `A ${credential.kind} login cannot run ${params.agent}. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  if (credential.kind === 'codex-auth-lease') {
    // Until the coordinator's checkout lease and epoch exist, a Codex login here could refresh twice.
    throw new OrchestrationError(
      'capability_unsupported',
      'This computer does not take Codex logins from a paired Orca yet. No effects were applied.',
      { effectsApplied: false }
    )
  }
  const file = grantFile(userDataPath, peer, params.grantId)
  return inGrantOrder(file, async () => {
    const existing = await readStoredGrant(userDataPath, peer, params.grantId)
    if (existing) {
      // Installed once: a retried start re-puts the same login, which stays as it was; anything
      // else under that id is refused. A new login is a new grant.
      if (existing.agent !== params.agent || existing.accountId !== params.accountId) {
        throw new OrchestrationError(
          'invalid_argument',
          `Grant ${params.grantId} already exists. No effects were applied.`,
          { effectsApplied: false }
        )
      }
      return { grantId: params.grantId }
    }
    const stored: StoredGrant = {
      grantId: params.grantId,
      peer,
      agent: params.agent,
      accountId: params.accountId,
      ...(params.label ? { label: params.label } : {}),
      token: credential.token,
      ...(credential.kind === 'model-relay-launch' ? { relayUrl: credential.relayUrl } : {})
    }
    await mkdir(workerClaudeHome(userDataPath, peer), { recursive: true, mode: 0o700 })

    await stageCredentialFile(file, JSON.stringify(stored), {
      createDirectory: true,
      durable: true
    })
    return { grantId: params.grantId }
  })
}

const grantWrites = new Map<string, Promise<unknown>>()

/** One put per grant file at a time, so two concurrent first puts cannot both install. */
function inGrantOrder<T>(file: string, run: () => Promise<T>): Promise<T> {
  const next = (grantWrites.get(file) ?? Promise.resolve()).catch(() => undefined).then(run)
  grantWrites.set(file, next)
  void next
    .finally(() => {
      if (grantWrites.get(file) === next) {
        grantWrites.delete(file)
      }
    })
    .catch(() => undefined)
  return next
}

export async function readStoredGrant(
  userDataPath: string,
  peer: string,
  grantId: string
): Promise<StoredGrant | null> {
  try {
    const raw = await readFile(grantFile(userDataPath, peer, grantId), 'utf8')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written only by putWorkerAccountGrant in this private directory; its peer is checked here.
    const stored = JSON.parse(raw) as StoredGrant
    return stored.peer === peer && stored.grantId === grantId ? stored : null
  } catch {
    return null
  }
}

/** The env that runs one launch on a granted account; refused rather than run on another one. */
export async function workerAccountGrantLaunchEnv(
  userDataPath: string,
  ref: WorkerAccountGrantRefValue,
  peer: string
): Promise<Record<string, string>> {
  const stored = await readStoredGrant(userDataPath, peer, ref.grantId)
  if (!stored || stored.agent !== ref.agent || stored.accountId !== ref.accountId) {
    throw new OrchestrationError(
      'invalid_argument',
      'The account this worker was given is not on this computer. No effects were applied.',
      { effectsApplied: false }
    )
  }
  const marker = grantMarker(peer, stored.grantId)
  if (stored.relayUrl) {
    // With a client certificate on this host its agents go through the loopback forwarder.
    const relayUrl = (await relayForwarderUrl()) ?? stored.relayUrl
    if (stored.agent === 'codex') {
      await writeRelayCodexConfig(workerRelayCodexHome(userDataPath, peer), relayUrl)
    }
    return stored.agent === 'claude'
      ? {
          [CLAUDE_LAUNCH_ACCOUNT_PIN_ENV]: workerClaudeHome(userDataPath, peer),
          [LAUNCH_ACCOUNT_GRANT_ENV]: marker,
          ANTHROPIC_BASE_URL: `${relayUrl}/anthropic`,
          CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
          // Without it Claude fetches its plugin marketplace from downloads.claude.ai on its own.
          CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL: '1',
          DISABLE_AUTOUPDATER: '1'
        }
      : {
          [CODEX_LAUNCH_ACCOUNT_PIN_ENV]: workerRelayCodexHome(userDataPath, peer),
          [LAUNCH_ACCOUNT_GRANT_ENV]: marker
        }
  }
  if (stored.agent === 'claude') {
    return {
      [CLAUDE_LAUNCH_ACCOUNT_PIN_ENV]: workerClaudeHome(userDataPath, peer),
      [LAUNCH_ACCOUNT_GRANT_ENV]: marker
    }
  }
  return { [CODEX_LAUNCH_ACCOUNT_PIN_ENV]: workerCodexHome(userDataPath, peer, stored.accountId) }
}

/**
 * Deletes a coordinator's own grants here: all of them (unjoined, trust lowered) or those of one
 * account (its login removed or rotated). Running workers keep the login until they stop; revoke
 * the token at its provider to end it at once.
 */
export async function revokeWorkerAccountGrants(
  userDataPath: string,
  peer: string,
  filter: { accountId?: string }
): Promise<string[]> {
  let names: string[]
  try {
    names = await readdir(peerGrantsDir(userDataPath, peer))
  } catch {
    return []
  }
  const revoked: string[] = []
  for (const name of names.filter((entry) => entry.endsWith('.json'))) {
    const grantId = name.slice(0, -'.json'.length)
    const stored = await readStoredGrant(userDataPath, peer, grantId)
    if (stored && (!filter.accountId || stored.accountId === filter.accountId)) {
      await rm(grantFile(userDataPath, peer, grantId), { force: true })
      revoked.push(grantId)
    }
  }
  return revoked
}
