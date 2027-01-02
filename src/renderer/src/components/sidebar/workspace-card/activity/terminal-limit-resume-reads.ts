// A host's scheduled resumes of usage-limited terminal agents, read when a row shows a stop.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { TerminalLimitResume } from '../../../../../../shared/terminal/limit-resume/terminal-limit-resume'

type HostReads = { resumes: readonly TerminalLimitResume[]; inFlight: Promise<void> | null }

const hosts = new Map<string, HostReads>()
const listeners = new Set<() => void>()
// The host schedules a stop once its account switch settles, which can trail the row by seconds.
const REREAD_DELAYS_MS = [3_000, 15_000, 60_000]
// The local window hears no change events: a shown resume is read again once due, then each minute.
const DUE_REREAD_MS = 60_000
const MAX_TIMER_MS = 2_147_483_647

const hostKey = (target: RuntimeClientTarget): string =>
  target.kind === 'local' ? 'local' : `env:${target.environmentId}`

function hostReads(target: RuntimeClientTarget): HostReads {
  const key = hostKey(target)
  let reads = hosts.get(key)
  if (!reads) {
    reads = { resumes: [], inFlight: null }
    hosts.set(key, reads)
  }
  return reads
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function reload(target: RuntimeClientTarget): Promise<void> {
  const reads = hostReads(target)
  reads.inFlight ??= callRuntimeRpc<{ resumes: TerminalLimitResume[] }>(
    target,
    'terminal.limitResumes',
    {},
    { background: true }
  )
    .then(
      (result) => {
        reads.resumes = result.resumes
      },
      // A host without the method, or out of reach, schedules nothing a row can show.
      () => undefined
    )
    .finally(() => {
      reads.inFlight = null
      listeners.forEach((listener) => listener())
    })
  return reads.inFlight
}

function find(
  target: RuntimeClientTarget,
  paneKey: string,
  stoppedAt: number
): TerminalLimitResume | undefined {
  return hosts
    .get(hostKey(target))
    ?.resumes.find((entry) => entry.paneKey === paneKey && entry.stoppedAt === stoppedAt)
}

/** The pane's resume for the stop it shows; null `stoppedAt` reads nothing. `target` must be stable. */
export function useTerminalLimitResume(
  target: RuntimeClientTarget | null,
  paneKey: string,
  stoppedAt: number | null
): TerminalLimitResume | undefined {
  const resume = useSyncExternalStore(subscribe, () =>
    target && stoppedAt !== null ? find(target, paneKey, stoppedAt) : undefined
  )
  useEffect(() => {
    if (!target || stoppedAt === null) {
      return
    }
    void reload(target)
    const timers = REREAD_DELAYS_MS.map((delay) =>
      setTimeout(() => {
        if (!find(target, paneKey, stoppedAt)) {
          void reload(target)
        }
      }, delay)
    )
    return () => timers.forEach(clearTimeout)
  }, [target, paneKey, stoppedAt])
  const [dueReads, setDueReads] = useState(0)
  const resumeAt = resume?.cancelled ? undefined : resume?.resumeAt
  useEffect(() => {
    if (!target || resumeAt === undefined) {
      return
    }
    const untilDue = resumeAt - Date.now()
    const timer = setTimeout(
      () => void reload(target).then(() => setDueReads((count) => count + 1)),
      Math.min(untilDue > 0 ? untilDue + 5_000 : DUE_REREAD_MS, MAX_TIMER_MS)
    )
    return () => clearTimeout(timer)
  }, [target, resumeAt, dueReads])
  return resume
}

/** The host said its resumes changed. */
export function invalidateTerminalLimitResumes(target: RuntimeClientTarget): void {
  if (hosts.has(hostKey(target))) {
    void reload(target)
  }
}

/** A person's cancel or resume now; the host's answer is read back for every row. */
export async function actOnTerminalLimitResume(
  target: RuntimeClientTarget,
  action: 'terminal.cancelLimitResume' | 'terminal.resumeLimitNow',
  paneKey: string
): Promise<void> {
  try {
    await callRuntimeRpc(target, action, { paneKey })
  } finally {
    await reload(target)
  }
}
