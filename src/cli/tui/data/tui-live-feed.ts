// Keeps the snapshot current: the runtime's client-event stream says when to re-read, and a lost
// stream reconnects with backoff, so status changes arrive without polling a quiet host.
import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import type { RuntimeClient } from '../../runtime/client'
import type { RuntimeStreamSubscription } from '../../runtime/connection/runtime-client-subscribe'
import { RuntimeClientError } from '../../runtime/connection/types'
import type { TuiConnection } from '../model/tui-state'
import { readTuiSnapshot, type TuiSnapshot } from './tui-snapshot'
import { errorMessage } from '#shared/errors/error-message'

// Events after which a row, a terminal or a project may read differently.
const REFRESH_EVENTS = new Set([
  'reposChanged',
  'worktreesChanged',
  'worktreeRowsChanged',
  'agentListChanged',
  'sidebarInputsChanged',
  'pullRequestChanged',
  'terminalAgentAttention',
  'worktreeTerminalSleepState',
  'workspaceMetadataSet',
  'gitStatusChanged',
  'activateWorktree'
])
const DEBOUNCE_MS = 250
const MAX_WAIT_MS = 1500
// Each re-read is three listings; a busy host or slow link must not get one more than once a second.
const MIN_READ_GAP_MS = 1000
// A net under the events: terminals opened elsewhere have no event of their own.
const SAFETY_REFRESH_MS = 30_000
const POLL_MS = 10_000
const RETRY_STEPS_MS = [1000, 2000, 4000, 8000, 10_000]

export type TuiLiveFeedHandlers = {
  onSnapshot: (snapshot: TuiSnapshot) => void
  onConnection: (state: TuiConnection, detail?: string) => void
}

export class TuiLiveFeed {
  private stream: RuntimeStreamSubscription | null = null
  private stopped = false
  private epoch = 0
  private debounce: NodeJS.Timeout | null = null
  private firstPending = 0
  private safety: NodeJS.Timeout | null = null
  private retry: NodeJS.Timeout | null = null
  private retries = 0
  private reading: Promise<void> | null = null
  private queued: Promise<void> | null = null
  private lastReadAt = 0

  constructor(
    private client: RuntimeClient,
    private readonly handlers: TuiLiveFeedHandlers
  ) {}

  start(): void {
    void this.connect()
  }

  /** Points the feed at another host; the old stream closes first. */
  switchClient(client: RuntimeClient): void {
    this.client = client
    this.teardown()
    this.retries = 0
    void this.connect()
  }

  stop(): void {
    this.stopped = true
    this.teardown()
  }

  /** A read that starts now, or right after the one in flight; reads never overlap. */
  refreshNow(): Promise<void> {
    if (!this.reading) {
      return this.startRead()
    }
    if (!this.queued) {
      const epoch = this.epoch
      this.queued = this.reading
        .catch(() => {})
        .then(() => {
          this.queued = null
          return epoch === this.epoch && !this.stopped ? this.startRead() : undefined
        })
    }
    return this.queued
  }

  private startRead(): Promise<void> {
    const epoch = this.epoch
    const client = this.client
    this.lastReadAt = Date.now()
    const read = readTuiSnapshot(client)
      .then((snapshot) => {
        if (epoch === this.epoch && !this.stopped) {
          this.handlers.onSnapshot(snapshot)
        }
      })
      .finally(() => {
        if (this.reading === read) {
          this.reading = null
        }
      })
    this.reading = read
    return read
  }

  private teardown(): void {
    this.epoch += 1
    for (const timer of [this.debounce, this.safety, this.retry]) {
      if (timer) {
        clearTimeout(timer)
      }
    }
    this.debounce = this.safety = this.retry = null
    // A read of the old host may hang; the next host starts fresh instead of waiting on it.
    this.reading = null
    this.queued = null
    this.stream?.unsubscribe()
    this.stream = null
  }

  private schedule(): void {
    const now = Date.now()
    if (!this.debounce) {
      this.firstPending = now
    } else {
      clearTimeout(this.debounce)
    }
    const settle = Math.min(DEBOUNCE_MS, this.firstPending + MAX_WAIT_MS - now)
    const gap = this.lastReadAt + MIN_READ_GAP_MS - now
    const epoch = this.epoch
    this.debounce = setTimeout(
      () => {
        this.debounce = null
        if (epoch !== this.epoch) {
          return
        }
        if (this.reading) {
          // Events during a read wait for it, then for the gap, instead of queuing a second read.
          void this.reading.catch(() => {}).then(() => epoch === this.epoch && this.schedule())
          return
        }
        void this.refreshNow().catch((error: unknown) => this.lost(error))
      },
      Math.max(0, settle, gap)
    )
  }

  private armSafety(intervalMs: number): void {
    const epoch = this.epoch
    this.safety = setTimeout(() => {
      if (epoch !== this.epoch) {
        return
      }
      void this.refreshNow().then(
        () => epoch === this.epoch && this.armSafety(intervalMs),
        // A failed read is a lost connection like any other: reconnect, then live or polling again.
        (error: unknown) => epoch === this.epoch && this.lost(error)
      )
    }, intervalMs)
  }

  private async connect(): Promise<void> {
    const epoch = this.epoch
    this.handlers.onConnection(this.retries === 0 ? 'connecting' : 'lost')
    let resolveEnd: (error: Error | null) => void = () => {}
    const ended = new Promise<Error | null>((resolve) => {
      resolveEnd = resolve
    })
    let stream: RuntimeStreamSubscription
    try {
      stream = await this.client.subscribe(
        'runtime.clientEvents.subscribe',
        {},
        {
          onResponse: (response) => {
            const frame = response.ok ? response.result : null
            const type =
              typeof frame === 'object' && frame !== null && 'type' in frame ? frame.type : null
            if (typeof type === 'string' && REFRESH_EVENTS.has(type)) {
              this.schedule()
            }
          },
          onError: (error) => resolveEnd(error),
          onClose: () => resolveEnd(null)
        }
      )
    } catch (error) {
      if (epoch !== this.epoch || this.stopped) {
        return
      }
      if (streamUnsupported(error)) {
        await this.startPolling(epoch)
        return
      }
      this.lost(error)
      return
    }
    if (epoch !== this.epoch || this.stopped) {
      stream.unsubscribe()
      return
    }
    this.stream = stream
    try {
      await this.refreshNow()
    } catch (error) {
      if (epoch === this.epoch) {
        this.lost(error)
      }
      return
    }
    // A subscribe resolves once sent, so a refusal can arrive after it; the read above waited long enough.
    const error = await Promise.race([ended, Promise.resolve(undefined)])
    if (error === undefined && epoch === this.epoch && !this.stopped) {
      this.retries = 0
      this.handlers.onConnection('live')
      this.armSafety(SAFETY_REFRESH_MS)
    }
    const end = await ended
    if (epoch !== this.epoch || this.stopped) {
      return
    }
    if (end && streamUnsupported(end)) {
      this.teardown()
      await this.startPolling(this.epoch)
      return
    }
    this.lost(end)
  }

  /** Hosts that cannot stream to this client still answer reads; re-read on a slow timer. */
  private async startPolling(epoch: number): Promise<void> {
    try {
      await this.refreshNow()
    } catch (error) {
      this.lost(error)
      return
    }
    if (epoch === this.epoch) {
      this.handlers.onConnection('polling')
      this.armSafety(POLL_MS)
    }
  }

  private lost(error: unknown): void {
    if (this.stopped) {
      return
    }
    this.teardown()
    this.handlers.onConnection('lost', error ? messageOf(error) : undefined)
    const delay = RETRY_STEPS_MS[Math.min(this.retries, RETRY_STEPS_MS.length - 1)] ?? 10_000
    this.retries += 1
    this.retry = setTimeout(() => {
      this.retry = null
      void this.connect()
    }, delay)
  }
}

function messageOf(error: unknown): string {
  return errorMessage(error)
}

function streamUnsupported(error: unknown): boolean {
  return (
    isMethodMissing(error, HOSTS_BEFORE.v1_4_327) ||
    (error instanceof RuntimeClientError &&
      ['unsupported_environment', 'incompatible_runtime', 'forbidden'].includes(error.code))
  )
}
