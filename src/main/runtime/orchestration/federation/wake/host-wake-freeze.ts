import { performance } from 'node:perf_hooks'
import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  addWakeHold,
  countWakeResumeSend,
  listFreezableDispatches,
  listWakeHolds,
  pruneSettledWakeHolds,
  readWakeHold,
  recordWakeVerdict,
  removeWakeHold,
  type WakeHold
} from '../../db/federation/wake-hold-store'

/** How often the clocks are compared, and the gap between them that means this host was asleep. */
const WAKE_CHECK_MS = 5_000
const WAKE_GAP_MS = 15_000
/** A resume is repeated on this many checks before its hold goes: a daemon acknowledges a signal before
 *  delivering it, and a repeated resume is harmless. */
const RESUME_SENDS = 3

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
  | { status: 'not_held' | 'stale_answer' | 'superseded_already' }

/** After this host sleeps, the work remote homes coordinate here may have moved elsewhere. On wake it
 *  freezes that work's agents and holds them until each home answers: go releases, superseded keeps
 *  it frozen for the home to stop. No answer keeps it held. */
export class HostWakeFreeze {
  private timer: ReturnType<typeof setTimeout> | null = null
  private lastWall = 0
  private lastMono = 0
  // Answers and resumes for one hold run one at a time, in arrival order.
  private readonly queues = new Map<string, Promise<unknown>>()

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
    this.scheduleCheck()
  }

  private scheduleCheck(): void {
    this.timer = setTimeout(() => {
      void this.check().finally(() => {
        if (this.timer) {
          this.scheduleCheck()
        }
      })
    }, WAKE_CHECK_MS)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  /** Wall time runs on through a sleep while this process's own clock does not. A wall-clock step
   *  (NTP, a manual change, a hypervisor pause) also looks like a wake: the home answers go for work it
   *  did not move, so such a freeze lasts one round trip. Processes that left the PTY's process groups
   *  (setsid daemons) are not frozen; Windows is not frozen at all. */
  async check(): Promise<string[]> {
    const wall = this.wall()
    const mono = this.mono()
    const gap = wall - this.lastWall - (mono - this.lastMono)
    this.lastWall = wall
    this.lastMono = mono
    const frozen = gap > WAKE_GAP_MS ? await this.freezeAfterWake(new Date(wall).toISOString()) : []
    await this.repeatResumes()
    return frozen
  }

  /** Answered go: the resume is sent again on a few checks, then the hold goes. */
  private async repeatResumes(): Promise<void> {
    const db = this.deps.db()
    for (const hold of db ? listWakeHolds(db) : []) {
      if (hold.verdict === 'go') {
        await this.serialized(hold.dispatchId, () => this.sendResume(hold.dispatchId))
      }
    }
  }

  private async sendResume(dispatchId: string): Promise<void> {
    const db = this.deps.db()
    const hold = db ? readWakeHold(db, dispatchId) : null
    if (!db || !hold) {
      return
    }
    // false: its terminal has no live process left, so nothing remains frozen.
    await this.deps.signalTerminal(hold.terminalHandle, 'SIGCONT')
    countWakeResumeSend(db, dispatchId)
    if (hold.resumeSends + 1 >= RESUME_SENDS) {
      removeWakeHold(db, dispatchId)
    }
  }

  private serialized<T>(dispatchId: string, run: () => Promise<T>): Promise<T> {
    const previous = this.queues.get(dispatchId) ?? Promise.resolve()
    const next = previous.catch(() => undefined).then(run)
    this.queues.set(dispatchId, next)
    void next
      .finally(() => {
        if (this.queues.get(dispatchId) === next) {
          this.queues.delete(dispatchId)
        }
      })
      .catch(() => undefined)
    return next
  }

  /** Freezes every running remote-owned agent here; returns the dispatches now held. */
  async freezeAfterWake(wokeAt: string): Promise<string[]> {
    const db = this.deps.db()
    if (!db) {
      return []
    }
    // Windows has no process stop: no hold is claimed that nothing enforces; the zombie rule remains.
    if (process.platform === 'win32') {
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

  /** A home's answer for one held dispatch. Refused when older than one applied, for an earlier hold
   *  (wokeAt), or a go after superseded; the same answer repeated retries an attempt that failed. */
  answer(
    dispatchId: string,
    generation: number,
    verdict: WakeAnswerVerdict,
    wokeAt?: string
  ): Promise<WakeAnswerResult> {
    return this.serialized(dispatchId, async () => {
      const db = this.deps.db()
      const hold = db ? readWakeHold(db, dispatchId) : null
      if (!db || !hold) {
        return { status: 'not_held' }
      }
      const stale =
        (hold.lastGeneration !== null && generation < hold.lastGeneration) ||
        (wokeAt !== undefined && wokeAt !== hold.wokeAt)
      if (stale) {
        return { status: 'stale_answer' }
      }
      if (!recordWakeVerdict(db, dispatchId, verdict, generation)) {
        return { status: 'superseded_already' }
      }
      if (verdict === 'superseded') {
        // Still frozen: the caller stops it, and releases only once the stop is confirmed.
        return { status: 'kept_frozen' }
      }
      await this.sendResume(dispatchId)
      return { status: 'released' }
    })
  }

  /** After a confirmed stop: lets the pending termination land, then the hold goes. */
  releaseStopped(dispatchId: string): Promise<void> {
    return this.serialized(dispatchId, async () => {
      const db = this.deps.db()
      const hold = db ? readWakeHold(db, dispatchId) : null
      if (!db || !hold) {
        return
      }
      await this.deps.signalTerminal(hold.terminalHandle, 'SIGCONT')
      removeWakeHold(db, dispatchId)
    })
  }
}
