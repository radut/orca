import { createHash } from 'node:crypto'
import {
  isWorkerAccountAgent,
  WORKER_ACCOUNT_SELECTED,
  type AccountGrantPutParamsValue,
  type WorkerAccountGrantRefValue
} from '../../../../shared/orchestration/worker-accounts/worker-account-grant'
import { readClaudeWorkerToken } from '../../../claude-accounts/worker-tokens/claude-worker-token-store'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { OrchestrationError } from '../orchestration-error'
import { workerAccountCandidates } from './worker-account-candidates'
import { pickWorkerAccount } from './worker-account-pick'
import { recordWorkerAccountHandout } from './worker-account-handouts'
import { hostTakesWorkerLogins } from './worker-account-trust'
import { ORCHESTRATION_WORKER_ACCOUNT_GRANT_RUNTIME_CAPABILITY } from '../../../../shared/orchestration/orchestration-runtime-capabilities'
import type { OrchestrationWorkerServer } from '../federation/environment-transport'
import type { RemoteRunLinkRow } from '../db/remote-owned/remote-run-links'
import { callRemoteOwnedServer } from '../federation/remote-owned/remote-owned-calls'
import { serverSupports } from '../federation/remote-owned/remote-owned-server-capability'

const GRANT_PUT_TIMEOUT_MS = 15_000

export type SendGrant = (params: AccountGrantPutParamsValue, timeoutMs: number) => Promise<unknown>

/**
 * Before a start on a paired server: pick the account, put its login there, and return the grant
 * the start names. Undefined keeps the server's own account, as before. Without `--account` a
 * grant goes only when this computer holds a worker login for its selected account.
 */
export async function grantWorkerAccountOnServer(args: {
  runtime: Pick<OrcaRuntimeService, 'getAccountsSnapshot'>
  params: { account?: string; agent?: string }
  serverName: string
  /** Stable per start, so a retried start re-puts the same grant instead of leaving another. */
  grantId: string
  /** Owner trust tier: only such a host is ever handed a login. */
  hostTrusted: boolean
  serverTakesGrants: boolean
  send: SendGrant
}): Promise<WorkerAccountGrantRefValue | undefined> {
  const { params } = args
  const explicit = params.account !== undefined
  if (!isWorkerAccountAgent(params.agent)) {
    if (explicit) {
      throw refusal('--account with --on needs --agent claude or --agent codex.')
    }
    return undefined
  }
  const agent = params.agent
  if (!args.hostTrusted) {
    if (explicit) {
      throw refusal(
        `${args.serverName} is not trusted with logins; its agents run on accounts added on it.`
      )
    }
    return undefined
  }
  if (!args.serverTakesGrants) {
    if (explicit) {
      throw refusal(`${args.serverName} is too old to run a worker on an account it is given.`)
    }
    return undefined
  }
  const snapshot = await args.runtime.getAccountsSnapshot()
  const pick = pickWorkerAccount(
    params.account ?? WORKER_ACCOUNT_SELECTED,
    workerAccountCandidates(snapshot, agent, () => false)
  )
  if (pick.kind === 'refused') {
    throw refusal(pick.reason)
  }
  if (pick.kind === 'host-default') {
    return undefined
  }
  if (agent === 'codex') {
    if (explicit) {
      throw refusal('Handing a Codex login to a paired server is not supported yet.')
    }
    return undefined
  }
  const token = await readClaudeWorkerToken(pick.accountId)
  if (!token) {
    if (explicit) {
      throw refusal(
        `Claude account ${pick.accountId} has no worker login on this computer. Run \`claude setup-token\` signed in as that account, then save its output with \`orca account worker-login set --agent claude --account ${pick.accountId}\`.`
      )
    }
    return undefined
  }
  const ref: WorkerAccountGrantRefValue = {
    grantId: args.grantId,
    agent,
    accountId: pick.accountId
  }
  await args.send(
    { ...ref, credential: { kind: 'claude-setup-token', token } },
    GRANT_PUT_TIMEOUT_MS
  )
  return ref
}

function refusal(message: string): OrchestrationError {
  return new OrchestrationError('invalid_argument', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

/**
 * The account fields a remote-owned start sends: the grant, and `account` cleared, so the server
 * never picks from its own list on this Orca's behalf.
 */
export async function grantRemoteOwnedWorkerAccount(
  runtime: OrcaRuntimeService,
  server: OrchestrationWorkerServer,
  link: RemoteRunLinkRow,
  params: { account?: string; agent?: string },
  requestKey: string
): Promise<{ account: undefined; accountGrant?: WorkerAccountGrantRefValue }> {
  const accountGrant = await grantWorkerAccountOnServer({
    runtime,
    params,
    serverName: server.name,
    grantId: grantIdFor(requestKey),
    hostTrusted: hostTakesWorkerLogins(server.environmentId, server.peerFingerprint),
    serverTakesGrants: await serverSupports(
      runtime,
      server,
      ORCHESTRATION_WORKER_ACCOUNT_GRANT_RUNTIME_CAPABILITY
    ),
    send: (grant, timeoutMs) =>
      callRemoteOwnedServer(runtime, link, {
        method: 'orchestration.accountGrantPut',
        params: grant,
        timeoutMs,
        whileLink: ['open']
      })
  })
  if (accountGrant) {
    recordWorkerAccountHandout(runtime.getOrchestrationDb(), {
      grant_id: accountGrant.grantId,
      conversation_id: link.conversation_id,
      account_id: accountGrant.accountId,
      dispatch_id: null
    })
  }
  return accountGrant ? { account: undefined, accountGrant } : { account: undefined }
}

export function grantIdFor(requestKey: string): string {
  return `grant-${createHash('sha256').update(`grant\n${requestKey}`).digest('hex').slice(0, 32)}`
}
