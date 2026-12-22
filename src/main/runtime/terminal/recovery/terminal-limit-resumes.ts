import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { TerminalLimitResume } from '../../../../shared/terminal/limit-resume/terminal-limit-resume'
import { writePluginFileAtomically } from '../../../plugins/installation/plugin-atomic-file-write'

/** What a due resume did: settled, or try again at `retryAt` on a (possibly other) account. */
export type TerminalLimitResumeFire =
  | 'done'
  | { retryAt: number; accountId: string | null; accountLabel?: string; onOwnAccount: boolean }

export type TerminalLimitResumesDeps = {
  /** Where the schedule survives a restart; null keeps it in memory only. */
  filePath: () => string | null
  now: () => number
  setTimer: (run: () => void, delayMs: number) => { cancel: () => void }
  fire: (entry: TerminalLimitResume) => Promise<TerminalLimitResumeFire>
  onChange?: (paneKey: string) => void
  /** A stop newly scheduled, not a retry or a re-read of one already known. */
  onScheduled?: (entry: TerminalLimitResume) => void
}

const MAX_ENTRIES = 64
// setTimeout's longest delay; a later resume re-arms when it wakes.
const MAX_TIMER_MS = 2_147_483_647

/** Scheduled resumes of usage-limited terminal agents, kept across restarts; at most one per pane. */
export class TerminalLimitResumes {
  private readonly entries = new Map<string, TerminalLimitResume>()
  private readonly timers = new Map<string, { cancel: () => void }>()
  private readonly firing = new Set<string>()
  private disposed = false
  /** Null until the saved schedule was read; a write before then would drop it. */
  private writes: Promise<void> | null = null

  constructor(private readonly deps: TerminalLimitResumesDeps) {}

  async restore(): Promise<void> {
    const path = this.deps.filePath()
    if (!path || this.writes) {
      return
    }
    this.writes = Promise.resolve()
    const raw: unknown = await readFile(path, 'utf-8').then(
      (text) => JSON.parse(text),
      () => null
    )
    const parsed = z.array(TerminalLimitResume).safeParse(raw)
    // A stop scheduled while the file was read is newer than the saved one.
    for (const entry of parsed.success ? parsed.data.slice(-MAX_ENTRIES) : []) {
      if (!this.entries.has(entry.paneKey)) {
        this.entries.set(entry.paneKey, entry)
        this.arm(entry)
      }
    }
    this.persist()
  }

  /** Settles once every change so far is on disk. */
  saved(): Promise<void> {
    return this.writes ?? Promise.resolve()
  }

  get(paneKey: string): TerminalLimitResume | undefined {
    return this.entries.get(paneKey)
  }

  /** When Orca resumes this stop by itself; undefined once cancelled or for another stop. */
  resumeAtFor(paneKey: string, stoppedAt: number): number | undefined {
    const entry = this.entries.get(paneKey)
    return entry?.stoppedAt === stoppedAt && !entry.cancelled ? entry.resumeAt : undefined
  }

  list(): TerminalLimitResume[] {
    return [...this.entries.values()]
  }

  /** A person's cancel of the same stop holds when the stop is scheduled again. */
  schedule(entry: TerminalLimitResume): void {
    const previous = this.entries.get(entry.paneKey)
    const cancelled = previous?.stoppedAt === entry.stoppedAt && previous.cancelled === true
    const next = cancelled ? { ...entry, cancelled: true } : { ...entry, cancelled: undefined }
    this.entries.delete(entry.paneKey)
    this.entries.set(entry.paneKey, next)
    if (this.entries.size > MAX_ENTRIES) {
      this.remove(this.entries.keys().next().value!)
    }
    this.arm(next)
    this.changed(entry.paneKey)
    if (previous?.stoppedAt !== entry.stoppedAt) {
      this.deps.onScheduled?.(next)
    }
  }

  cancel(paneKey: string): boolean {
    const entry = this.entries.get(paneKey)
    if (!entry) {
      return false
    }
    this.timers.get(paneKey)?.cancel()
    this.timers.delete(paneKey)
    this.entries.set(paneKey, { ...entry, cancelled: true })
    this.changed(paneKey)
    return true
  }

  /** Runs the resume now, cancelled or not. */
  async resumeNow(paneKey: string): Promise<boolean> {
    const entry = this.entries.get(paneKey)
    if (!entry) {
      return false
    }
    const resumed = { ...entry, cancelled: undefined }
    this.entries.set(paneKey, resumed)
    await this.run(resumed)
    return true
  }

  /** The stop ended another way (a new turn, the pane closed); `stoppedAt` spares a newer stop. */
  drop(paneKey: string, stoppedAt?: number): void {
    const entry = this.entries.get(paneKey)
    if (entry && (stoppedAt === undefined || entry.stoppedAt === stoppedAt)) {
      this.remove(paneKey)
      this.changed(paneKey)
    }
  }

  dispose(): void {
    this.disposed = true
    this.timers.forEach((timer) => timer.cancel())
    this.timers.clear()
  }

  private remove(paneKey: string): void {
    this.timers.get(paneKey)?.cancel()
    this.timers.delete(paneKey)
    this.entries.delete(paneKey)
  }

  private arm(entry: TerminalLimitResume): void {
    this.timers.get(entry.paneKey)?.cancel()
    this.timers.delete(entry.paneKey)
    if (entry.cancelled || this.disposed) {
      return
    }
    const delay = Math.max(0, entry.resumeAt - this.deps.now())
    this.timers.set(
      entry.paneKey,
      this.deps.setTimer(
        () => {
          const current = this.entries.get(entry.paneKey)
          if (current === entry) {
            void (delay > MAX_TIMER_MS ? this.arm(entry) : this.run(entry))
          }
        },
        Math.min(delay, MAX_TIMER_MS)
      )
    )
  }

  private async run(entry: TerminalLimitResume): Promise<void> {
    const { paneKey } = entry
    if (this.firing.has(paneKey) || this.disposed) {
      return
    }
    this.firing.add(paneKey)
    this.timers.get(paneKey)?.cancel()
    this.timers.delete(paneKey)
    let result: TerminalLimitResumeFire
    try {
      result = await this.deps.fire(entry)
    } catch (error) {
      console.warn('[runtime] terminal usage-limit resume failed', { paneKey, error })
      result = 'done'
    } finally {
      this.firing.delete(paneKey)
    }
    // A newer stop of the pane scheduled meanwhile is its own.
    if (this.entries.get(paneKey)?.stoppedAt !== entry.stoppedAt) {
      return
    }
    if (result === 'done') {
      this.drop(paneKey, entry.stoppedAt)
      return
    }
    this.schedule({
      ...entry,
      resumeAt: result.retryAt,
      accountId: result.accountId,
      accountLabel: result.accountLabel,
      onOwnAccount: result.onOwnAccount,
      cancelled: undefined
    })
  }

  private changed(paneKey: string): void {
    this.persist()
    this.deps.onChange?.(paneKey)
  }

  private persist(): void {
    const path = this.deps.filePath()
    if (!path || !this.writes) {
      return
    }
    // Writes run in order, each saving the schedule as it is when it runs.
    this.writes = this.writes
      .then(() => writePluginFileAtomically(path, JSON.stringify(this.list())))
      .catch((error: unknown) =>
        console.warn('[runtime] saving terminal usage-limit resumes failed', { error })
      )
  }
}
