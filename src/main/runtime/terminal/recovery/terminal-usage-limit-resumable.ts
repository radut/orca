import type { AgentPaneChange } from '../../../agent-hooks/observations/agent-transition-detector'
import type { TerminalOutcomeEntry } from './terminal-outcome-tracking'
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import { trackTerminalOutcome } from './terminal-outcome-tracking'
import { scheduleUnmovedStopResume } from './terminal-limit-resume-plan'
import { TerminalUsageLimit, type TerminalLimitSwitchOutcome } from './terminal-usage-limit'

const UNMOVED: TerminalLimitSwitchOutcome = { outcome: 'unmoved' }

/** The usage-limit trigger whose stops no account took resume at the earliest reset across accounts. */
export class ResumableTerminalUsageLimit extends TerminalUsageLimit {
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
