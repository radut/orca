// When and on which account a usage-limited terminal agent resumes, and the resume itself.
import type { AgentStatusIpcPayload } from '../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { TerminalLimitResume } from '../../../../shared/terminal/limit-resume/terminal-limit-resume'
import type {
  AutomaticSwitchAdapter,
  AutomaticSwitchProvider,
  AutomaticSwitchTerminalLimit
} from '../../../providers/accounts/automatic-switch-adapter'
import { isAgentPaneIdlePhase } from '../../session-lifecycle/projection/automatic-pane-move'
import type { TerminalLimitResumeFire, TerminalLimitResumes } from './terminal-limit-resumes'
import type { TerminalLimitSwitchOutcome, TerminalUsageLimitDeps } from './terminal-usage-limit'
import type { AgentPaneChange } from '../../../agent-hooks/observations/agent-transition-detector'

export type TerminalLimitResumeDeps = {
  schedule: () => TerminalLimitResumes
  continuesAfterLimit: () => boolean
  /** The other account that resets first while every other one is spent; needs switching on. */
  earliestOtherReset: (
    provider: AutomaticSwitchProvider,
    now: number
  ) => { at: number; accountId: string } | undefined
  accountLabel: (provider: AutomaticSwitchProvider, accountId: string | null) => string | undefined
  /** Types the continue prompt into the pane's agent; false when it did not go in. */
  sendContinue: (paneKey: string) => Promise<boolean>
}

export type TerminalLimitResumeContext = {
  deps: TerminalUsageLimitDeps
  adapterForAgent: (agentType: string) => AutomaticSwitchAdapter | undefined
  /** The usage-limit switch and move, run again for the pane's current stop. */
  switchAtReset: (paneKey: string) => Promise<TerminalLimitSwitchOutcome>
}

// A resume that could not switch tries again no sooner than this.
const RESUME_RETRY_FLOOR_MS = 60_000
// How long a due resume waits for its pane's row to come back after a restart.
const RESUME_ROW_WAIT_MS = 30 * 60_000

/** The earliest reset across the pane's own account and every other one, and on which. */
export function terminalLimitResumePlan(
  deps: Pick<TerminalUsageLimitDeps, 'resumes' | 'now'>,
  paneKey: string,
  row: AgentStatusIpcPayload,
  adapter: Pick<AutomaticSwitchAdapter, 'provider' | 'label'>,
  limit: AutomaticSwitchTerminalLimit,
  account: string | null
): TerminalLimitResume | undefined {
  const resumes = deps.resumes
  if (!resumes?.continuesAfterLimit()) {
    return undefined
  }
  const own = limit.resetsAt
  const other = resumes.earliestOtherReset(adapter.provider, deps.now())
  const elsewhere =
    other !== undefined && other.accountId !== account && (own === undefined || other.at < own)
  const at = elsewhere ? other.at : own
  if (at === undefined) {
    return undefined
  }
  const accountId = elsewhere ? other.accountId : account
  const accountLabel = resumes.accountLabel(adapter.provider, accountId)
  return {
    paneKey,
    provider: adapter.provider,
    agentLabel: adapter.label,
    stoppedAt: row.stateStartedAt,
    resumeAt: at,
    accountId,
    ...(accountLabel !== undefined && { accountLabel }),
    onOwnAccount: !elsewhere
  }
}

/** A due resume: continue on the pane's own account, or switch to the one that reset first. */
export async function resumeTerminalAtReset(
  context: TerminalLimitResumeContext,
  entry: TerminalLimitResume
): Promise<TerminalLimitResumeFire> {
  const { deps } = context
  const resumes = deps.resumes
  const row = deps.readHookRow(entry.paneKey)
  const now = deps.now()
  // A pane restored after a restart may not have its row, terminal or agent back yet.
  const again = (): TerminalLimitResumeFire =>
    now < entry.resumeAt + RESUME_ROW_WAIT_MS
      ? {
          retryAt: now + RESUME_RETRY_FLOOR_MS,
          accountId: entry.accountId,
          ...(entry.accountLabel !== undefined && { accountLabel: entry.accountLabel }),
          onOwnAccount: entry.onOwnAccount
        }
      : 'done'
  if (row === null) {
    return again()
  }
  if (
    !resumes ||
    row?.stateStartedAt !== entry.stoppedAt ||
    !isAgentPaneIdlePhase(deps.phaseOf(entry.paneKey))
  ) {
    return 'done'
  }
  if (entry.onOwnAccount) {
    // An open dialog or a terminal not yet back holds the prompt; try again shortly.
    return (await resumes.sendContinue(entry.paneKey)) ? 'done' : again()
  }
  if (!row.agentType || !deps.isSwitchingEnabled(row.agentType)) {
    return 'done'
  }
  const outcome = await context.switchAtReset(entry.paneKey)
  if (outcome.outcome !== 'unmoved') {
    return 'done'
  }
  const next = await planPaneResume(context, entry.paneKey)
  if (!next) {
    return again()
  }
  return next.resumeAt > now
    ? {
        retryAt: Math.max(next.resumeAt, now + RESUME_RETRY_FLOOR_MS),
        accountId: next.accountId,
        ...(next.accountLabel !== undefined && { accountLabel: next.accountLabel }),
        onOwnAccount: next.onOwnAccount
      }
    : 'done'
}

/** A stop no account took resumes at the earliest reset across accounts. */
export function scheduleUnmovedStopResume(
  context: TerminalLimitResumeContext,
  paneKey: string,
  outcome: TerminalLimitSwitchOutcome
): TerminalLimitSwitchOutcome {
  if (outcome.outcome === 'unmoved' && context.deps.resumes) {
    scheduleTerminalReset(context, paneKey)
  }
  return outcome
}

/** A new turn ends a pane's resume; with switching off, no other account can take a stop, so it
 *  resumes on its own account at its reset. */
export function observeTerminalLimitResumes(
  context: TerminalLimitResumeContext,
  change: AgentPaneChange
): void {
  const resumes = context.deps.resumes
  if (!resumes) {
    return
  }
  if (
    (change.kind === 'moved' && change.to === 'working') ||
    (change.kind === 'seeded' && change.fromTitle && change.phase === 'working')
  ) {
    resumes.schedule().drop(change.paneKey)
    return
  }
  const ended =
    change.kind === 'moved'
      ? isAgentPaneIdlePhase(change.to) && !isAgentPaneIdlePhase(change.from)
      : change.kind === 'seeded' && !change.fromTitle && isAgentPaneIdlePhase(change.phase)
  // Switching is per agent: only a pane whose agent switches off resumes on its own account.
  const agent = ended ? context.deps.readHookRow(change.paneKey)?.agentType : undefined
  if (
    ended &&
    change.workspace?.sshHostId === null &&
    !(agent && context.deps.isSwitchingEnabled(agent))
  ) {
    scheduleTerminalReset(context, change.paneKey)
  }
}

function scheduleTerminalReset(context: TerminalLimitResumeContext, paneKey: string): void {
  void planPaneResume(context, paneKey)
    .then((resume) => {
      if (resume && resume.resumeAt > context.deps.now()) {
        context.deps.resumes?.schedule().schedule(resume)
      }
    })
    .catch((error: unknown) =>
      console.warn('[runtime] scheduling a terminal usage-limit resume failed', { paneKey, error })
    )
}

/** The resume of a pane's current limit stop, read from its row and its pane's account. */
async function planPaneResume(
  { deps, adapterForAgent }: TerminalLimitResumeContext,
  paneKey: string
): Promise<TerminalLimitResume | undefined> {
  const resumes = deps.resumes
  const row = deps.readHookRow(paneKey)
  if (
    !resumes ||
    row?.mainAgent?.outcome !== 'failure' ||
    row.structuredHost ||
    row.providerSessionOnly ||
    !row.agentType ||
    !resumes.continuesAfterLimit()
  ) {
    return undefined
  }
  const adapter = adapterForAgent(row.agentType)
  const terminal = adapter?.terminal
  const limit = terminal?.limit?.(row, deps.now()) ?? null
  if (!adapter || !terminal || !limit) {
    return undefined
  }
  const pane = terminal.paneForKey
    ? terminal.paneForKey(paneKey)
    : ((await terminal.panes()).find((candidate) => candidate.paneKey === paneKey) ?? null)
  const account = pane ? terminal.paneAccount(pane) : undefined
  return account === undefined
    ? undefined
    : terminalLimitResumePlan(deps, paneKey, row, adapter, limit, account)
}
