import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  addRelayPause,
  hasOpenWakeHoldOnPty,
  listRelayPauses,
  removeRelayPause
} from '../../db/federation/relay-pause-store'
import { listFreezableDispatches } from '../../db/federation/wake-hold-store'

const RELAY_CHECK_MS = 5_000
/** Consecutive failed checks before work pauses: one slow answer pauses nothing. */
const RELAY_FAILURES_TO_PAUSE = 3

export type HostRelayPauseDeps = {
  db: () => OrchestrationDb | null
  /** True when the coordinator's relay answers its health route. */
  relayAnswers: () => Promise<boolean>
  resolvePty: (handle: string) => string | null
  signalPty: (ptyId: string, signal: 'SIGSTOP' | 'SIGCONT') => Promise<void>
  now?: () => number
}

/** A worker host has no route but the coordinator's relay. When the relay stops answering, the work
 *  remote homes run here is paused (it could only fail its model and git calls) and resumed by the host
 *  itself once the relay is back. A PTY that also has an open wake hold stays frozen for its home. */
export class HostRelayPause {
  private timer: ReturnType<typeof setTimeout> | null = null
  private failures = 0

  constructor(private readonly deps: HostRelayPauseDeps) {}

  start(): void {
    if (!this.timer) {
      this.schedule()
    }
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  get paused(): boolean {
    const db = this.deps.db()
    return db ? listRelayPauses(db).length > 0 : false
  }

  private schedule(): void {
    this.timer = setTimeout(() => {
      void this.check().finally(() => {
        if (this.timer) {
          this.schedule()
        }
      })
    }, RELAY_CHECK_MS)
    this.timer.unref?.()
  }

  async check(): Promise<void> {
    const answers = await this.deps.relayAnswers().catch(() => false)
    this.failures = answers ? 0 : this.failures + 1
    if (answers) {
      await this.resumeAll()
    } else if (this.failures >= RELAY_FAILURES_TO_PAUSE) {
      await this.pauseAll()
    }
  }

  private async pauseAll(): Promise<void> {
    const db = this.deps.db()
    if (!db || process.platform === 'win32') {
      return
    }
    const pausedAt = new Date(this.deps.now?.() ?? Date.now()).toISOString()
    for (const work of listFreezableDispatches(db)) {
      const ptyId = this.deps.resolvePty(work.terminalHandle)
      if (!ptyId) {
        continue
      }
      // The PTY the pause records is the one stopped, and later the one resumed.
      const pause = addRelayPause(db, { dispatchId: work.dispatchId, ptyId, pausedAt })
      await this.deps.signalPty(pause.ptyId, 'SIGSTOP').catch((error: unknown) => {
        console.warn(`[orchestration] Pausing ${work.dispatchId} without the relay failed:`, error)
      })
    }
  }

  private async resumeAll(): Promise<void> {
    const db = this.deps.db()
    for (const pause of db ? listRelayPauses(db) : []) {
      try {
        if (db && !hasOpenWakeHoldOnPty(db, pause.ptyId)) {
          await this.deps.signalPty(pause.ptyId, 'SIGCONT')
        }
        if (db) {
          removeRelayPause(db, pause.dispatchId)
        }
      } catch (error) {
        console.warn(`[orchestration] Resuming ${pause.dispatchId} after the relay failed:`, error)
      }
    }
  }
}
