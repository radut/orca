import { workspaceRunsOwnAccount } from '../../../providers/accounts/workspace-account-pin'
import { automaticAccountSwitchReasonText } from '../../../providers/accounts/automatic-switch-reason'
import type {
  AutomaticSwitchAdapter,
  AutomaticSwitchTerminalLimit,
  AutomaticSwitchTerminalPane
} from '../../../providers/accounts/automatic-switch-adapter'
import { cutCooldownResetAt } from '../../../../shared/settings/host-owned-settings'
import type { TerminalLimitSwitchOutcome } from './terminal-usage-limit-detect'
import { noteFreshOffHostLimit } from './terminal-usage-limit-cooldown'

/** A workspace pinned to its own account stays on it; a limit says why it did not move. */
export function workspacePinnedOutcome(
  adapter: AutomaticSwitchAdapter,
  pane: AutomaticSwitchTerminalPane,
  limit: AutomaticSwitchTerminalLimit | null,
  spent?: { turnEndedAt: number; now: number }
): TerminalLimitSwitchOutcome | null {
  if (!workspaceRunsOwnAccount(adapter.provider, pane.pty)) {
    return null
  }
  const account = adapter.terminal?.paneAccount(pane)
  // The pinned account is still spent (host selection or not), and no switch records it here.
  if (limit && spent && account !== undefined) {
    const { turnEndedAt, now } = spent
    const resetAt = cutCooldownResetAt({ resetsAt: limit.resetsAt, turnEndedAt }, now)
    noteFreshOffHostLimit(adapter, account, limit, turnEndedAt, resetAt, now)
  }
  const reasonText = automaticAccountSwitchReasonText('workspace-pinned', adapter.label)
  return limit === null ? { outcome: 'unmoved' } : { outcome: 'unmoved', reasonText }
}
