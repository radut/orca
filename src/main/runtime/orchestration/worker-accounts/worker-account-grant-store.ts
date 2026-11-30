import { mkdir, readFile } from 'node:fs/promises'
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

/** A Codex login lives in its home's auth.json, so each granted Codex account has its own home. */
export function workerCodexHome(userDataPath: string, peer: string, accountId: string): string {
  return join(peerRoot(userDataPath, peer), 'codex', encodeURIComponent(accountId), 'home')
}

export function grantFile(userDataPath: string, grantId: string): string {
  return join(grantsRoot(userDataPath), 'grants', `${grantId}.json`)
}

export type StoredGrant = {
  grantId: string
  /** The paired coordinator that put it; only that coordinator's starts launch on it. */
  peer: string
  agent: AccountGrantPutParamsValue['agent']
  accountId: string
  label?: string
  /** Claude only; a Codex login is kept in its home's auth.json. */
  token?: string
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
  const existing = await readStoredGrant(userDataPath, params.grantId)
  // A retried start puts the same grant again; anyone else's put under that id is refused.
  if (
    existing &&
    (existing.peer !== peer ||
      existing.agent !== params.agent ||
      existing.accountId !== params.accountId)
  ) {
    throw new OrchestrationError(
      'invalid_argument',
      `Grant ${params.grantId} already exists. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const stored: StoredGrant = {
    grantId: params.grantId,
    peer,
    agent: params.agent,
    accountId: params.accountId,
    ...(params.label ? { label: params.label } : {})
  }
  await mkdir(workerClaudeHome(userDataPath, peer), { recursive: true, mode: 0o700 })
  stored.token = credential.token
  await stageCredentialFile(grantFile(userDataPath, params.grantId), JSON.stringify(stored), {
    createDirectory: true,
    durable: true
  })
  return { grantId: params.grantId }
}

export async function readStoredGrant(
  userDataPath: string,
  grantId: string
): Promise<StoredGrant | null> {
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: written only by putWorkerAccountGrant in this private directory; fields are checked below.
    return JSON.parse(await readFile(grantFile(userDataPath, grantId), 'utf8')) as StoredGrant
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
  const stored = await readStoredGrant(userDataPath, ref.grantId)
  if (
    !stored ||
    stored.peer !== peer ||
    stored.agent !== ref.agent ||
    stored.accountId !== ref.accountId
  ) {
    throw new OrchestrationError(
      'invalid_argument',
      'The account this worker was given is not on this computer. No effects were applied.',
      { effectsApplied: false }
    )
  }
  if (stored.agent === 'claude') {
    return {
      [CLAUDE_LAUNCH_ACCOUNT_PIN_ENV]: workerClaudeHome(userDataPath, peer),
      [LAUNCH_ACCOUNT_GRANT_ENV]: stored.grantId
    }
  }
  return { [CODEX_LAUNCH_ACCOUNT_PIN_ENV]: workerCodexHome(userDataPath, peer, stored.accountId) }
}
