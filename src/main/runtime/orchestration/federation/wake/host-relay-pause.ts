import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  addRelayPause,
  hasOpenWakeHoldOnPty,
  listRelayPauses,
  removeRelayPause
} from '../../db/federation/relay-pause-store'
import { listFreezableDispatches } from '../../db/federation/wake-hold-store'
import { withDispatchSignalLock } from './dispatch-signal-lock'

/** A check every 5 s after the previous one ended, each waiting up to 3 s: three failed checks pause
 *  work 15 to 25 s after the relay went away. */
const RELAY_CHECK_MS = 5_000
/** Consecutive failed checks before work pauses: one slow answer pauses nothing. */
const RELAY_FAILURES_TO_PAUSE = 3
/** Consecutive good checks before paused work resumes, so a flapping link does not stop and start it. */
const RELAY_SUCCESSES_TO_RESUME = 2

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
  private successes = 0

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

  /** With no relay configured: releases persisted pauses, retrying every check until none is left. */
  drain(): void {
    if (this.timer) {
      return
    }
    const attempt = (): void => {
      void this.resumeAll()
        .then(() => {
          const db = this.deps.db()
          return db !== null && listRelayPauses(db).length > 0
        })
        // A database closed meanwhile (shutdown) leaves nothing to drain here.
        .catch(() => false)
        .then((more) => {
          if (more) {
            this.timer = setTimeout(attempt, RELAY_CHECK_MS)
            this.timer.unref?.()
          } else {
            this.timer = null
          }
        })
    }
    attempt()
  }

  get paused(): boolean {
    const db = this.deps.db()
    return db ? listRelayPauses(db).length > 0 : false
  }

  private schedule(): void {
    this.timer = setTimeout(() => {
      void this.check()
        .catch((error: unknown) => console.warn('[orchestration] Relay check failed:', error))
        .finally(() => {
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
    this.successes = answers ? this.successes + 1 : 0
    if (answers && this.successes >= RELAY_SUCCESSES_TO_RESUME) {
      await this.resumeAll()
    } else if (this.failures >= RELAY_FAILURES_TO_PAUSE) {
      await this.pauseAll()
    }
  }

  private async pauseAll(): Promise<void> {
    const db = this.deps.db()
    // Windows has no process stop, so its work is not paused; gateway-dependent work there needs its own
    // policy before it is enabled.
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
      await withDispatchSignalLock(work.dispatchId, async () => {
        const pause = addRelayPause(db, { dispatchId: work.dispatchId, ptyId, pausedAt })
        await this.deps.signalPty(pause.ptyId, 'SIGSTOP')
      }).catch((error: unknown) => {
        console.warn(`[orchestration] Pausing ${work.dispatchId} without the relay failed:`, error)
      })
    }
  }

  /** Resumes every paused agent, except one a wake hold still keeps frozen for its home. Also run once
   *  at start on a host with no relay configured, so pauses from an earlier configuration end. */
  async resumeAll(): Promise<void> {
    const db = this.deps.db()
    if (!db) {
      return
    }
    for (const pause of listRelayPausesSafely(db)) {
      await withDispatchSignalLock(pause.dispatchId, async () => {
        if (!hasOpenWakeHoldOnPty(db, pause.ptyId)) {
          await this.deps.signalPty(pause.ptyId, 'SIGCONT')
        }
        removeRelayPause(db, pause.dispatchId)
      }).catch((error: unknown) => {
        console.warn(`[orchestration] Resuming ${pause.dispatchId} after the relay failed:`, error)
      })
    }
  }
}

function listRelayPausesSafely(db: OrchestrationDb): ReturnType<typeof listRelayPauses> {
  try {
    return listRelayPauses(db)
  } catch {
    return []
  }
}
