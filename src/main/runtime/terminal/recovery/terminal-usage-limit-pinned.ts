import { workspaceRunsOwnAccount } from '../../../providers/accounts/workspace-account-pin'
import { automaticAccountSwitchReasonText } from '../../../providers/accounts/automatic-switch-reason'
import type { AutomaticSwitchAdapter } from '../../../providers/accounts/automatic-switch-adapter'
import type { TerminalLimitSwitchOutcome } from './terminal-usage-limit-detect'

/** A workspace pinned to its own account stays on it; a limit says why it did not move. */
export function workspacePinnedOutcome(
  adapter: AutomaticSwitchAdapter,
  pty: Parameters<typeof workspaceRunsOwnAccount>[1],
  limit: unknown
): TerminalLimitSwitchOutcome | null {
  if (!workspaceRunsOwnAccount(adapter.provider, pty)) {
    return null
  }
  const reasonText = automaticAccountSwitchReasonText('workspace-pinned', adapter.label)
  return limit === null ? { outcome: 'unmoved' } : { outcome: 'unmoved', reasonText }
}
