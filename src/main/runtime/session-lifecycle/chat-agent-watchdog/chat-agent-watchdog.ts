import {
  classifyChatAgentExit,
  isChatAgentSuspension,
  isDeliberateChatAgentExit,
  isPlannedChatAgentExit
} from '#shared/native-chat/agent-presence/chat-agent-watchdog-policy'
import type {
  ChatAgentRestartOutcome,
  ChatAgentWatchdogDeps,
  ChatAgentWatchdogPane,
  ChatAgentWatchdogRecord
} from './chat-agent-watchdog-types'
import { ClosedChatPaneSweep } from './closed-chat-pane-sweep'
import {
  chatAgentExitedRecord,
  chatAgentExitWithOom,
  chatAgentRunningRecord,
  chatAgentScheduledRecord,
  chatAgentStartedRecord
} from './chat-agent-running-record'
import { ChatAgentRestartCancels } from './chat-agent-restart-cancels'
import { ChatAgentShellFinishes } from './chat-agent-shell-finishes'
import { ChatAgentPaneGenerations } from './chat-agent-pane-generations'
import { ReplacedChatTerminalShells } from './replaced-chat-terminal-shells'

/** A restart that has not shown its agent by then failed, even when its terminal started. */
const RESTART_PROOF_MS = 45_000
/** An OSC 133;D is believed once the shell leads; the prompt's own commands lead it briefly first. */
const FINISH_CONFIRM_DELAY_MS = 400
/** How far an agent's finish mark can trail the heartbeat read that already saw its shell. */
const LATE_FINISH_MS = 2_000

/** One per host: watches every chat pane's agent, records why it left, and resumes it. */
export class ChatAgentWatchdog {
  private readonly records = new Map<string, ChatAgentWatchdogRecord>()
  private readonly restartTimers = new Map<string, () => void>()
  private readonly restartsInFlight = new Set<string>()
  private readonly restartProofDeadline = new Map<string, number>()
  private readonly cancels = new ChatAgentRestartCancels()
  private readonly closedPanes = new ClosedChatPaneSweep(() => this.deps.censusComplete?.() ?? true)
  private readonly replacedShells = new ReplacedChatTerminalShells()
  /** The shell's last reported exit code per terminal, for an exit a later read confirms; it knows a Ctrl+Z'd agent. */
  readonly finishes = new ChatAgentShellFinishes()
  private ticking = false
  private readonly generations = new ChatAgentPaneGenerations((pane) => this.readForeground(pane))

  constructor(private readonly deps: ChatAgentWatchdogDeps) {}

  /** What the last Orca run saved; a pane already seen in this run keeps its newer record. A resume that was pending
   *  when Orca stopped is rescheduled by the next tick. */
  restore(saved: Iterable<[string, ChatAgentWatchdogRecord]>): void {
    for (const [paneKey, record] of saved) {
      if (!this.records.has(paneKey)) {
        this.records.set(paneKey, record)
        this.closedPanes.noteRestored(paneKey)
      }
    }
  }

  /** Nothing to watch: no chat pane and no record of one. */
  isIdle(): boolean {
    return this.records.size === 0 && this.deps.listChatPanes().length === 0
  }

  /** The verdict, with the saved session and launch recipe, which outlive the terminal and Orca itself. */
  recordOf(paneKey: string): ChatAgentWatchdogRecord | null {
    return this.records.get(paneKey) ?? null
  }

  /** Any program in front passes for a running agent, but only the agent itself clears a recorded exit: an editor
   *  opened after it left must not receive the chat's text. A restart Orca launched is proven by its own read. */
  private async readForeground(
    pane: ChatAgentWatchdogPane
  ): Promise<'agent' | 'shell' | 'unknown'> {
    const foreground = await this.deps.readForeground(pane.ptyId, pane.agent)
    if (
      foreground !== 'agent' ||
      !this.deps.readExactForeground ||
      !this.isAgentGone(pane.paneKey) ||
      this.restartProofDeadline.has(pane.paneKey)
    ) {
      return foreground
    }
    return (await this.deps.readExactForeground(pane.ptyId, pane.agent)) === 'agent'
      ? 'agent'
      : 'unknown'
  }

  /** The chat must not type into this pane: its agent left and is not back yet. */
  isAgentGone(paneKey: string): boolean {
    const phase = this.records.get(paneKey)?.state.phase
    return phase !== undefined && phase !== 'running'
  }

  /** A send's fresh read: an agent in front is back (resumed by hand), a shell in front is never typed into, with or
   *  without a record; only an unknown or outdated read leaves the record's verdict. */
  async confirmGone(pane: ChatAgentWatchdogPane): Promise<boolean> {
    const foreground = await this.generations.readFresh(pane)
    if (foreground === 'agent') {
      if (!this.restartsInFlight.has(pane.paneKey)) {
        this.noteRunning(pane, this.records.get(pane.paneKey))
      }
      return false
    }
    if (foreground === 'shell') {
      if (this.records.get(pane.paneKey)?.seenPtyId === pane.ptyId) {
        await this.recordExit(pane, null)
      }
      return true
    }
    // A Ctrl+Z's hold leaves its shell taking the typing.
    return this.isAgentGone(pane.paneKey) || this.finishes.isSuspended(pane.ptyId)
  }

  noteCommandFinished(ptyId: string, exitCode: number | null): void {
    const pane = this.deps.listChatPanes().find((candidate) => candidate.ptyId === ptyId)
    const record = pane ? this.records.get(pane.paneKey) : undefined
    if (!pane || record?.seenPtyId !== ptyId) {
      return
    }
    // Only a running agent's finish counts: a restart in flight owns the pane until it settles.
    if (record.state.phase !== 'running') {
      if (!isChatAgentSuspension(exitCode)) {
        // The shell reports the agent's own command before any later one: only the first finish after an exit is its.
        const agentsOwn = !this.finishes.has(ptyId)
        const at = this.deps.now()
        this.finishes.note(ptyId, exitCode, at)
        if (agentsOwn) {
          this.correctInferredExit(pane.paneKey, exitCode, at)
        }
      }
      return
    }
    // A command run in the shell before the agent's exit is confirmed must not replace the agent's code.
    if (this.finishes.isConfirming(ptyId)) {
      return
    }
    this.generations.bump(pane.paneKey)
    const at = this.deps.now()
    // Kept for a suspension too: the heartbeat then sees the shell and must not call it an exit.
    this.finishes.note(ptyId, exitCode, at)
    if (isChatAgentSuspension(exitCode)) {
      return
    }
    this.deps.schedule(() => {
      // recordExit takes only a running agent's exit.
      void this.generations
        .readFresh(pane)
        .then((foreground) =>
          foreground === 'shell' ? this.recordExit(pane, exitCode) : undefined
        )
        .finally(() => this.finishes.settle(ptyId, at))
    }, FINISH_CONFIRM_DELAY_MS)
  }

  /** The heartbeat: one fresh foreground read per chat pane. */
  async tick(): Promise<void> {
    if (this.ticking) {
      return
    }
    this.ticking = true
    try {
      const panes = this.deps.listChatPanes()
      await Promise.all(panes.map((pane) => this.checkPane(pane).catch(() => undefined)))
      this.forgetClosedPanes(new Set(panes.map((pane) => pane.paneKey)))
    } finally {
      this.ticking = false
    }
  }

  /** The user picked Resume / Start fresh / Close, or switched auto-restart off: stop retrying. */
  cancelRestart(paneKey: string): void {
    this.cancelTimer(paneKey)
    // An attempt already dispatched may still fail to show its agent: that ends retrying too.
    const dispatched = this.restartsInFlight.has(paneKey) || this.restartProofDeadline.has(paneKey)
    this.cancels.cancel(paneKey, dispatched)
    this.generations.bump(paneKey)
    // Saved at once, an attempt in flight too: a host stopped before it settles must not restore a pending resume.
    const record = this.records.get(paneKey)
    if (record?.state.phase === 'restarting') {
      this.update(paneKey, { ...record, state: { ...record.state, phase: 'gave-up' } })
    }
  }

  /** The heartbeat saw the shell before the agent's own finish arrived and took the exit for a kill: a deliberate
   *  code just after it stops the pending resume. */
  private correctInferredExit(paneKey: string, exitCode: number | null, at: number): void {
    const record = this.records.get(paneKey)
    const exit = record?.state.exit
    const cause = classifyChatAgentExit(exitCode)
    if (
      !record ||
      !exit ||
      exit.cause !== 'gone' ||
      !isDeliberateChatAgentExit(cause) ||
      at - exit.at > LATE_FINISH_MS ||
      (record.state.phase !== 'exited' && record.state.phase !== 'restarting') ||
      this.restartsInFlight.has(paneKey) ||
      this.restartProofDeadline.has(paneKey)
    ) {
      return
    }
    this.cancelTimer(paneKey)
    const { nextAttemptAt: _dropped, ...state } = record.state
    this.update(paneKey, {
      ...record,
      state: { ...state, phase: 'exited', exit: { ...exit, exitCode, cause } }
    })
  }

  private async checkPane(pane: ChatAgentWatchdogPane): Promise<void> {
    if (this.restartsInFlight.has(pane.paneKey)) {
      return
    }
    const foreground = await this.generations.readFresh(pane)
    const record = this.records.get(pane.paneKey)
    if (foreground === 'agent') {
      this.noteRunning(pane, record)
      return
    }
    // An outdated read decides nothing.
    if (!record || foreground === null) {
      return
    }
    const { phase } = record.state
    if (phase === 'running') {
      // A replaced terminal (Orca restarted, its agent killed with the old one) is believed after a while; longer
      // when it holds a launch of its own (an account switch or restore still starting its agent).
      if (
        foreground === 'shell' &&
        (record.seenPtyId === pane.ptyId || this.replacedShells.settled(pane, this.deps.now()))
      ) {
        await this.recordExit(pane, null)
      }
      return
    }
    if (phase === 'restarting') {
      const deadline = this.restartProofDeadline.get(pane.paneKey)
      if (deadline !== undefined && this.deps.now() >= deadline) {
        this.restartProofDeadline.delete(pane.paneKey)
        this.afterFailedRestart(pane.paneKey, 'did_not_start')
      } else if (deadline === undefined && !this.restartTimers.has(pane.paneKey)) {
        // Orca stopped with a resume pending.
        this.scheduleRestart(pane.paneKey)
      }
    }
  }

  private noteRunning(
    pane: ChatAgentWatchdogPane,
    record: ChatAgentWatchdogRecord | undefined
  ): void {
    this.restartProofDeadline.delete(pane.paneKey)
    this.cancels.takeDispatched(pane.paneKey)
    this.finishes.forget(pane.ptyId)
    // Also when the record is unchanged (same terminal and session): a finish still awaiting its read was a predecessor's.
    this.generations.bump(pane.paneKey)
    const next = chatAgentRunningRecord(pane, record, this.deps.now())
    if (next) {
      this.cancelTimer(pane.paneKey)
      this.update(pane.paneKey, next)
    }
  }

  private async recordExit(pane: ChatAgentWatchdogPane, reported: number | null): Promise<void> {
    const record = this.records.get(pane.paneKey)
    if (!record || record.state.phase !== 'running') {
      return
    }
    const at = this.deps.now()
    const exited = chatAgentExitedRecord(record, this.finishes.take(pane.ptyId, reported, at), at)
    if (!exited?.state.exit) {
      return
    }
    const { cause } = exited.state.exit
    // Claimed before the slow kernel-log read, so a second report of the same exit stops here.
    this.generations.bump(pane.paneKey)
    this.update(pane.paneKey, exited)
    // A cancel bumps the generation too.
    const isCurrent = this.generations.check(pane.paneKey)
    const oom =
      cause === 'killed' || cause === 'gone' ? await this.deps.readOomKill(at - 60_000) : false
    const current = this.records.get(pane.paneKey)
    // A late deliberate finish may have corrected this exit during the kernel-log read.
    if (!current || current.state.exit?.at !== at || current.state.exit.cause !== cause) {
      return
    }
    const withOom = chatAgentExitWithOom(current, oom)
    // A cancel or newer fact during the kernel-log read stands: no recovery is scheduled behind it.
    const planned = isPlannedChatAgentExit(cause, oom, record.seenPtyId === pane.ptyId)
    if (planned || !this.deps.autoRestartEnabled() || !isCurrent()) {
      this.update(pane.paneKey, withOom)
      return
    }
    this.records.set(pane.paneKey, withOom)
    this.scheduleRestart(pane.paneKey)
  }

  private scheduleRestart(paneKey: string): void {
    const record = this.records.get(paneKey)
    if (!record) {
      return
    }
    const scheduled = chatAgentScheduledRecord(record, this.deps.now())
    if (!scheduled) {
      this.update(paneKey, { ...record, state: { ...record.state, phase: 'gave-up' } })
      return
    }
    this.cancelTimer(paneKey)
    this.restartTimers.set(
      paneKey,
      this.deps.schedule(() => {
        this.restartTimers.delete(paneKey)
        void this.runRestart(paneKey)
      }, scheduled.delay)
    )
    this.update(paneKey, scheduled.record)
  }

  private async runRestart(paneKey: string): Promise<void> {
    const record = this.records.get(paneKey)
    const pane = this.deps.listChatPanes().find((candidate) => candidate.paneKey === paneKey)
    if (
      !record ||
      record.state.phase !== 'restarting' ||
      !pane ||
      this.restartsInFlight.has(paneKey)
    ) {
      return
    }
    if (!this.deps.autoRestartEnabled()) {
      this.update(paneKey, { ...record, state: { ...record.state, phase: 'gave-up' } })
      return
    }
    const uncancelled = this.cancels.uncancelled(paneKey)
    const isCurrent = this.generations.check(paneKey)
    // The pane must also still be this chat's pane: one switched to a terminal meanwhile is no longer watched.
    const stillWanted = (): boolean =>
      isCurrent() && this.deps.autoRestartEnabled() && this.isChatPane(pane)
    // In flight from its first read, so no heartbeat schedules a second attempt meanwhile.
    this.restartsInFlight.add(paneKey)
    try {
      // Someone resumed it by hand meanwhile: never two agents on one session.
      const foreground = await this.readForeground(pane)
      if (this.records.get(paneKey) !== record || !stillWanted()) {
        return
      }
      if (foreground === 'agent') {
        this.noteRunning(pane, record)
        return
      }
      if (foreground !== 'shell') {
        // Unproven either way: the next tick inspects again without spending an attempt.
        return
      }
      const started = chatAgentStartedRecord(record, this.deps.now())
      this.update(paneKey, started)
      const outcome: ChatAgentRestartOutcome = await this.deps
        .restart(pane, started, stillWanted)
        .catch(() => ({ ok: false, reason: 'failed' }))
      if (outcome.ok) {
        this.restartProofDeadline.set(paneKey, this.deps.now() + RESTART_PROOF_MS)
        return
      }
      // A cancel that landed while the attempt ran is settled as the user asked: no retry.
      this.afterFailedRestart(paneKey, outcome.reason, !uncancelled())
    } finally {
      this.restartsInFlight.delete(paneKey)
    }
  }

  /** `cancelled`, or a cancel since its attempt was dispatched, ends retrying. */
  private afterFailedRestart(paneKey: string, reason: string, cancelled = false): void {
    cancelled = this.cancels.takeDispatched(paneKey) || cancelled
    const record = this.records.get(paneKey)
    if (!record) {
      return
    }
    const failed = { ...record, state: { ...record.state, lastFailure: reason } }
    // Without a session to resume, a retry would start a fresh agent: the user decides that.
    if (cancelled || reason === 'no_resume' || reason === 'held_elsewhere') {
      this.update(paneKey, { ...failed, state: { ...failed.state, phase: 'gave-up' } })
      return
    }
    this.records.set(paneKey, failed)
    this.scheduleRestart(paneKey)
  }

  private forgetClosedPanes(open: ReadonlySet<string>): void {
    const closed = this.closedPanes.sweep(
      this.records.keys(),
      (paneKey) => open.has(paneKey) || this.restartsInFlight.has(paneKey)
    )
    for (const paneKey of closed) {
      this.replacedShells.forget(paneKey)
      this.cancelTimer(paneKey)
      this.cancels.forget(paneKey)
      this.generations.forget(paneKey)
      this.records.delete(paneKey)
    }
    if (closed.length > 0) {
      this.deps.save(this.records)
    }
  }

  private isChatPane(pane: ChatAgentWatchdogPane): boolean {
    const { paneKey, ptyId } = pane
    return this.deps.listChatPanes().some((c) => c.paneKey === paneKey && c.ptyId === ptyId)
  }

  private cancelTimer(paneKey: string): void {
    this.restartTimers.get(paneKey)?.()
    this.restartTimers.delete(paneKey)
  }

  private update(paneKey: string, record: ChatAgentWatchdogRecord): void {
    this.records.set(paneKey, record)
    this.deps.save(this.records)
    this.deps.publish(paneKey, record.state)
  }
}
