import type { AgentPaneChange } from '../../../agent-hooks/observations/agent-transition-detector'
import type { TerminalOutcomeEntry } from './terminal-outcome-tracking'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { trackTerminalOutcome } from './terminal-outcome-tracking'
import { scheduleUnmovedStopResume } from './terminal-limit-resume-plan'
import { workspacePinnedOutcome } from './terminal-usage-limit-pinned'
import { TerminalUsageLimit, type TerminalLimitSwitchOutcome } from './terminal-usage-limit'

const UNMOVED: TerminalLimitSwitchOutcome = { outcome: 'unmoved' }

/** The usage-limit trigger whose stops no account took resume at the earliest reset across accounts;
 *  a workspace pinned to its own account never switches the host's account. */
export class ResumableTerminalUsageLimit extends TerminalUsageLimit {
  protected override async handle(
    ...args: Parameters<TerminalUsageLimit['handle']>
  ): Promise<TerminalLimitSwitchOutcome> {
    const [row, adapter, limit, pending, , entry] = args
    const terminal = adapter.terminal
    const pane = terminal?.paneForKey
      ? terminal.paneForKey(row.paneKey)
      : (await terminal?.panes().catch(() => []))?.find((c) => c.paneKey === row.paneKey)
    // A pane restarted since the limit is not the one that reached it, so its account isn't spent.
    const samePane =
      !entry.superseded &&
      this.deps.readHookRow(row.paneKey)?.stateStartedAt === entry.stateStartedAt
    const spent = samePane ? { turnEndedAt: entry.turnEndedAt, now: this.deps.now() } : undefined
    // A sign-out arrives with a synthetic empty limit, so a pinned pane records no cooldown for it.
    const pinnedLimit = pending && !pending.cause ? null : limit
    const pinned = pane && workspacePinnedOutcome(adapter, pane, pinnedLimit, spent)
    return pinned || super.handle(...args)
  }

  override observe(
    change: AgentPaneChange,
    snapshot?: AgentStatusIpcPayload | null,
    retry?: TerminalOutcomeEntry,
    matched?: Parameters<TerminalUsageLimit['observe']>[3]
  ): void {
    super.observe(change, snapshot, retry, matched)
    const row = this.deps.resumes ? this.deps.readHookRow(change.paneKey) : null
    const pending = row ? this.awaitLimitSwitch(change.paneKey, row.stateStartedAt) : null
    void pending?.then((outcome) => scheduleUnmovedStopResume(this, change.paneKey, outcome))
  }

  /** A due resume on the account that reset first runs this stop's switch and move again. */
  switchAtReset(paneKey: string): Promise<TerminalLimitSwitchOutcome> {
    const row = this.deps.readHookRow(paneKey)
    const adapter = row?.agentType ? this.adapterForAgent(row.agentType) : undefined
    const limit = row && adapter?.terminal?.limit?.(row, this.deps.now())
    if (!row || !adapter || !limit) {
      return Promise.resolve(UNMOVED)
    }
    const run = (entry: TerminalOutcomeEntry) =>
      this.handle(row, adapter, limit, null, false, entry)
    trackTerminalOutcome(this.outcomeByPane, this.settledOutcomeKeys, paneKey, row, run, true)
    return this.outcomeByPane.get(paneKey)!.promise
  }
}
