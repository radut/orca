import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '../../../../../shared/agent-accounts/managed-account-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'
import { RuntimeRpcCallError } from '../../rpc/calls/runtime-rpc-result'
import { translate } from '@/i18n/i18n'
import { REMOTE_ACCOUNT_MUTATION_TIMEOUT_MS } from './runtime-provider-accounts-client'

type ProviderAccountRename = { accountId: string; displayName: string | null }

async function renameOnHost<T>(
  target: Extract<RuntimeClientTarget, { kind: 'environment' }>,
  method: 'accounts.renameClaude' | 'accounts.renameCodex',
  rename: ProviderAccountRename,
  hostLabel: string | null
): Promise<T> {
  try {
    return await callRuntimeRpc<T>(target, method, rename, {
      timeoutMs: REMOTE_ACCOUNT_MUTATION_TIMEOUT_MS
    })
  } catch (error) {
    throw renameUnsupportedOnOldHost(error, hostLabel)
  }
}

/** Hosts older than account names lack the rename methods; say what to do instead of the raw RPC error. */
export function renameUnsupportedOnOldHost(error: unknown, hostLabel: string | null): unknown {
  if (!(error instanceof RuntimeRpcCallError && error.code === 'method_not_found')) {
    return error
  }
  return new Error(
    hostLabel === null
      ? translate(
          'accounts.rename.unsupportedHostNoName',
          'Update Orca on the remote server to change this setting there.'
        )
      : translate(
          'accounts.rename.unsupportedHost',
          'Update Orca on {{host}} to change this setting there.',
          { host: hostLabel }
        )
  )
}

export function renameClaudeProviderAccount(
  target: RuntimeClientTarget,
  rename: ProviderAccountRename,
  hostLabel: string | null
): Promise<ClaudeRateLimitAccountsState> {
  return target.kind === 'environment'
    ? renameOnHost(target, 'accounts.renameClaude', rename, hostLabel)
    : window.api.claudeAccounts.rename(rename)
}

export function renameCodexProviderAccount(
  target: RuntimeClientTarget,
  rename: ProviderAccountRename,
  hostLabel: string | null
): Promise<CodexRateLimitAccountsState> {
  return target.kind === 'environment'
    ? renameOnHost(target, 'accounts.renameCodex', rename, hostLabel)
    : window.api.codexAccounts.rename(rename)
}
