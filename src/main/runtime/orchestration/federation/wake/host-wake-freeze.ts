import { performance } from 'node:perf_hooks'
import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  addWakeHold,
  listFreezableDispatches,
  listWakeHolds,
  noteWakeAnswerGeneration,
  pruneSettledWakeHolds,
  readWakeHold,
  removeWakeHold,
  type WakeHold
} from '../../db/federation/wake-hold-store'

/** How often the clocks are compared, and the gap between them that means this host was asleep. */
const WAKE_CHECK_MS = 5_000
const WAKE_GAP_MS = 15_000

export type WakeAnswerVerdict = 'go' | 'superseded'

export type HostWakeFreezeDeps = {
  db: () => OrchestrationDb | null
  /** Stops (SIGSTOP) or resumes (SIGCONT) every process of a terminal; false when it has no live process. */
  signalTerminal: (handle: string, signal: 'SIGSTOP' | 'SIGCONT') => Promise<boolean>
  now?: () => number
  monotonic?: () => number
}

export type WakeAnswerResult =
  | { status: 'released' | 'kept_frozen' }
  | { status: 'not_held' | 'stale_answer' }

/** After this host sleeps, the work remote homes coordinate here may have moved elsewhere. On wake it
 *  freezes that work's agents and holds them until each home answers: go releases, superseded keeps
 *  it frozen for the home to stop. No answer keeps it held. */
export class HostWakeFreeze {
  private timer: ReturnType<typeof setInterval> | null = null
  private lastWall = 0
  private lastMono = 0

  constructor(private readonly deps: HostWakeFreezeDeps) {}

  private wall(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private mono(): number {
    return this.deps.monotonic?.() ?? performance.now()
  }

  start(): void {
    if (this.timer) {
      return
    }
    this.lastWall = this.wall()
    this.lastMono = this.mono()
    this.timer = setInterval(() => void this.check(), WAKE_CHECK_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  /** Wall time runs on through a sleep while this process's own clock does not. */
  async check(): Promise<string[]> {
    const wall = this.wall()
    const mono = this.mono()
    const gap = wall - this.lastWall - (mono - this.lastMono)
    this.lastWall = wall
    this.lastMono = mono
    return gap > WAKE_GAP_MS ? await this.freezeAfterWake(new Date(wall).toISOString()) : []
  }

  /** Freezes every running remote-owned agent here; returns the dispatches now held. */
  async freezeAfterWake(wokeAt: string): Promise<string[]> {
    const db = this.deps.db()
    if (!db) {
      return []
    }
    const frozen: string[] = []
    for (const work of listFreezableDispatches(db)) {
      addWakeHold(db, { dispatchId: work.dispatchId, terminalHandle: work.terminalHandle, wokeAt })
      try {
        await this.deps.signalTerminal(work.terminalHandle, 'SIGSTOP')
      } catch (error) {
        console.warn(`[orchestration] Freezing ${work.dispatchId} after wake failed:`, error)
      }
      frozen.push(work.dispatchId)
    }
    if (frozen.length > 0) {
      console.warn(
        `[orchestration] Woke from sleep; holding ${frozen.length} worker(s) for their homes.`
      )
    }
    return frozen
  }

  holds(): WakeHold[] {
    const db = this.deps.db()
    if (!db) {
      return []
    }
    pruneSettledWakeHolds(db)
    return listWakeHolds(db)
  }

  /** A home's answer for one held dispatch; an answer older than one already applied is refused. */
  async answer(
    dispatchId: string,
    generation: number,
    verdict: WakeAnswerVerdict
  ): Promise<WakeAnswerResult> {
    const db = this.deps.db()
    const hold = db ? readWakeHold(db, dispatchId) : null
    if (!db || !hold) {
      return { status: 'not_held' }
    }
    if (!noteWakeAnswerGeneration(db, dispatchId, generation)) {
      return { status: 'stale_answer' }
    }
    if (verdict === 'superseded') {
      // The home stops it (and its terminal) through its own supersede path; releasing would run two copies.
      return { status: 'kept_frozen' }
    }
    await this.deps.signalTerminal(hold.terminalHandle, 'SIGCONT')
    removeWakeHold(db, dispatchId)
    return { status: 'released' }
  }
}
