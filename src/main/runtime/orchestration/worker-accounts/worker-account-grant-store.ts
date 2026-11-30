import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stageCredentialFile } from '../../../credentials/credential-file-io'
import {
  CLAUDE_LAUNCH_ACCOUNT_PIN_ENV,
  CODEX_LAUNCH_ACCOUNT_PIN_ENV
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

/** One Claude folder for every granted Claude account here: the token picks the account, and the
 *  shared transcripts let a worker resume its conversation after it moves to another account. */
export function workerClaudeHome(userDataPath: string): string {
  return join(grantsRoot(userDataPath), 'claude-home')
}

/** A Codex login lives in its home's auth.json, so each granted Codex account has its own home. */
export function workerCodexHome(userDataPath: string, accountId: string): string {
  return join(grantsRoot(userDataPath), 'codex', encodeURIComponent(accountId), 'home')
}

function grantFile(userDataPath: string, grantId: string): string {
  return join(grantsRoot(userDataPath), 'grants', `${grantId}.json`)
}

type StoredGrant = {
  grantId: string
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
  params: AccountGrantPutParamsValue
): Promise<{ grantId: string }> {
  const { credential } = params
  if (!credentialFitsAgent(params.agent, credential)) {
    throw new OrchestrationError(
      'invalid_argument',
      `A ${credential.kind} login cannot run ${params.agent}. No effects were applied.`,
      { effectsApplied: false }
    )
  }
  const stored: StoredGrant = {
    grantId: params.grantId,
    agent: params.agent,
    accountId: params.accountId,
    ...(params.label ? { label: params.label } : {})
  }
  if (credential.kind === 'claude-setup-token') {
    await mkdir(workerClaudeHome(userDataPath), { recursive: true, mode: 0o700 })
    stored.token = credential.token
  } else {
    const home = workerCodexHome(userDataPath, params.accountId)
    await stageCredentialFile(join(home, 'auth.json'), credential.authJson, {
      createDirectory: true,
      durable: true
    })
    stored.epoch = credential.epoch
  }
  await stageCredentialFile(grantFile(userDataPath, params.grantId), JSON.stringify(stored), {
    createDirectory: true,
    durable: true
  })
  return { grantId: params.grantId }
}

async function readStoredGrant(userDataPath: string, grantId: string): Promise<StoredGrant | null> {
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
  ref: WorkerAccountGrantRefValue
): Promise<Record<string, string>> {
  const stored = await readStoredGrant(userDataPath, ref.grantId)
  if (!stored || stored.agent !== ref.agent || stored.accountId !== ref.accountId) {
    throw new OrchestrationError(
      'invalid_argument',
      'The account this worker was given is not on this computer. No effects were applied.',
      { effectsApplied: false }
    )
  }
  if (stored.agent === 'claude') {
    if (!stored.token) {
      throw new OrchestrationError('invalid_argument', 'The granted Claude login has no token.')
    }
    return {
      [CLAUDE_LAUNCH_ACCOUNT_PIN_ENV]: workerClaudeHome(userDataPath),
      CLAUDE_CODE_OAUTH_TOKEN: stored.token
    }
  }
  return { [CODEX_LAUNCH_ACCOUNT_PIN_ENV]: workerCodexHome(userDataPath, stored.accountId) }
}
