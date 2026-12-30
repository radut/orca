// Brings back chats whose agent is down: one try at a time per chat, on a bounded backoff, only
// while the chat's tab is open and the setting is on. A person's try runs the same single try.

import {
  agentSessionResurrectionDelayMs,
  type AgentSessionResurrection,
  type AgentSessionResurrectionReason
} from '../../../../shared/agent-session/lifecycle/agent-session-resurrection'

export type StructuredAgentSessionResurrectionTry = {
  ok: boolean
  /** Another try cannot help until a person changes something (another pane holds the chat, say). */
  final?: true
}

export type StructuredAgentSessionResurrectionDeps = {
  /** The setting: automatic tries run only while it is on. */
  enabled: () => boolean
  /** The chat is still open here (its tab was not closed). */
  open: (sessionId: string) => boolean
  /** Resume the chat's own session once; never starts beside a live or starting agent. */
  tryOnce: (sessionId: string) => Promise<StructuredAgentSessionResurrectionTry>
  publish: (sessionId: string) => void
  now: () => number
  /** Returns the timer's cancel. */
  setTimer?: (run: () => void, ms: number) => () => void
  onTryFailed?: (sessionId: string, error: unknown) => void
}

export type StructuredAgentSessionDownObservation = {
  /** Null when the chat's last turn does not say its agent is down. */
  down: { reason: AgentSessionResurrectionReason; automatic: boolean; failedAt?: number } | null
  /** A child runs or is starting. */
  alive: boolean
}

type Entry = {
  reason: AgentSessionResurrectionReason
  /** The failure this entry answers; a try that succeeded stays answered for it. */
  signature: string
  automatic: boolean
  tries: number
  lastTryAt?: number
  lastTryFailed?: true
  nextTryAt?: number
  cancelTimer?: () => void
  trying?: Promise<StructuredAgentSessionResurrectionTry>
}

export class StructuredAgentSessionResurrection {
  private readonly entries = new Map<string, Entry>()
  /** Failures a try already answered, so an agent that later idles out is not "down" again. */
  private readonly answered = new Map<string, string>()
  private disposed = false

  constructor(private readonly deps: StructuredAgentSessionResurrectionDeps) {}

  /** Called on every status projection; returns what the chat's summary shows. */
  observe(
    sessionId: string,
    { down, alive }: StructuredAgentSessionDownObservation
  ): AgentSessionResurrection | undefined {
    const entry = this.entries.get(sessionId)
    if (!down || alive) {
      if (entry && !entry.trying) {
        this.forget(sessionId)
      }
      return this.read(sessionId)
    }
    const signature = `${down.reason}:${down.failedAt ?? ''}`
    if (entry) {
      // A failed try writes a newer failure: the same entry, so its backoff goes on.
      entry.reason = down.reason
      entry.signature = signature
      entry.automatic = down.automatic
      if (!entry.automatic) {
        this.unschedule(entry)
      }
      return this.read(sessionId)
    }
    if (this.answered.get(sessionId) === signature || !this.deps.open(sessionId)) {
      return undefined
    }
    const created: Entry = { reason: down.reason, signature, automatic: down.automatic, tries: 0 }
    this.entries.set(sessionId, created)
    this.schedule(sessionId, created)
    return this.read(sessionId)
  }

  read(sessionId: string): AgentSessionResurrection | undefined {
    const entry = this.entries.get(sessionId)
    if (!entry) {
      return undefined
    }
    return {
      reason: entry.reason,
      ...(entry.lastTryAt !== undefined ? { lastTryAt: entry.lastTryAt } : {}),
      ...(entry.lastTryFailed ? { lastTryFailed: true as const } : {}),
      ...(entry.nextTryAt !== undefined ? { nextTryAt: entry.nextTryAt } : {}),
      ...(entry.trying ? { trying: true as const } : {})
    }
  }

  /** One try now; joins a try already running instead of starting another. */
  resurrectNow(sessionId: string): Promise<StructuredAgentSessionResurrectionTry> {
    const entry = this.entries.get(sessionId)
    if (!entry) {
      return Promise.resolve({ ok: true })
    }
    return this.run(sessionId, entry)
  }

  /** The person closed the chat, or it was deleted. */
  forget(sessionId: string): void {
    const entry = this.entries.get(sessionId)
    if (entry) {
      this.unschedule(entry)
      this.entries.delete(sessionId)
    }
  }

  /** Reapplies the setting to every chat that is down. */
  settingChanged(): void {
    for (const [sessionId, entry] of this.entries) {
      if (!entry.trying) {
        this.schedule(sessionId, entry)
        this.deps.publish(sessionId)
      }
    }
  }

  tracked(sessionId: string): boolean {
    return this.entries.has(sessionId) || this.answered.has(sessionId)
  }

  dispose(): void {
    this.disposed = true
    for (const entry of this.entries.values()) {
      this.unschedule(entry)
    }
    this.entries.clear()
  }

  private schedule(sessionId: string, entry: Entry): void {
    this.unschedule(entry)
    if (this.disposed || !entry.automatic || !this.deps.enabled()) {
      return
    }
    const delay = agentSessionResurrectionDelayMs(entry.tries)
    entry.nextTryAt = this.deps.now() + delay
    entry.cancelTimer = (this.deps.setTimer ?? defaultSetTimer)(() => {
      entry.cancelTimer = undefined
      if (this.entries.get(sessionId) !== entry) {
        return
      }
      if (!this.deps.open(sessionId)) {
        this.forget(sessionId)
        this.deps.publish(sessionId)
        return
      }
      if (!this.deps.enabled()) {
        entry.nextTryAt = undefined
        this.deps.publish(sessionId)
        return
      }
      void this.run(sessionId, entry)
    }, delay)
  }

  private unschedule(entry: Entry): void {
    entry.cancelTimer?.()
    entry.cancelTimer = undefined
    entry.nextTryAt = undefined
  }

  private run(sessionId: string, entry: Entry): Promise<StructuredAgentSessionResurrectionTry> {
    if (entry.trying) {
      return entry.trying
    }
    this.unschedule(entry)
    const trying = this.deps
      .tryOnce(sessionId)
      .catch((error: unknown): StructuredAgentSessionResurrectionTry => {
        this.deps.onTryFailed?.(sessionId, error)
        return { ok: false }
      })
      .then((result) => {
        entry.trying = undefined
        entry.tries += 1
        entry.lastTryAt = this.deps.now()
        if (this.entries.get(sessionId) !== entry) {
          return result
        }
        if (result.ok) {
          this.answered.set(sessionId, entry.signature)
          this.entries.delete(sessionId)
        } else {
          entry.lastTryFailed = true
          if (result.final) {
            entry.automatic = false
          }
          this.schedule(sessionId, entry)
        }
        this.deps.publish(sessionId)
        return result
      })
    entry.trying = trying
    this.deps.publish(sessionId)
    return trying
  }
}

function defaultSetTimer(run: () => void, ms: number): () => void {
  const timer = setTimeout(run, ms)
  timer.unref?.()
  return () => clearTimeout(timer)
}
