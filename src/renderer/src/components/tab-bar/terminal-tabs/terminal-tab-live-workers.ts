import {
  hasUnsettledOrchestrationDispatch,
  type AgentStatusEntry
} from '#shared/agent-status/contracts/agent-status-types'
import { isAgentStatusFresh } from '#shared/agent-status/contracts/agent-status-freshness'
import { parseAgentStatusPaneIdentity } from '#shared/agent-status/identity/agent-status-worktree-attribution'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { AcceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'

/** Dispatched workers still open under a chat, by the chat's tab id; freshness is read at lookup. */
export type LiveWorkerIndex = {
  statuses: AcceptedAgentStatuses
  cursor: number
  pending: number
  parentByWorker: Map<string, string>
  workersByParent: Map<string, Set<string>>
}

function openWorkerParentTab(entry: AgentStatusEntry): string | undefined {
  const parent = entry.orchestration?.parentPaneKey
  if (
    !parent ||
    entry.state === 'done' ||
    chatPaneKeySessionId(parent) === null ||
    !hasUnsettledOrchestrationDispatch(entry.orchestration)
  ) {
    return undefined
  }
  return parseAgentStatusPaneIdentity(parent)?.tabId
}

function place(index: LiveWorkerIndex, key: string, entry: AgentStatusEntry | undefined): void {
  const before = index.parentByWorker.get(key)
  const after = entry ? openWorkerParentTab(entry) : undefined
  if (before === after) {
    return
  }
  if (before !== undefined) {
    index.parentByWorker.delete(key)
    const workers = index.workersByParent.get(before)
    workers?.delete(key)
    if (workers?.size === 0) {
      index.workersByParent.delete(before)
    }
  }
  if (after !== undefined) {
    index.parentByWorker.set(key, after)
    const workers = index.workersByParent.get(after)
    if (workers) {
      workers.add(key)
    } else {
      index.workersByParent.set(after, new Set([key]))
    }
  }
}

/** Revisit only rows changed since the previous index, as terminalActivityPanes does. */
export function liveWorkerIndex(
  statuses: AcceptedAgentStatuses,
  previous?: LiveWorkerIndex
): LiveWorkerIndex {
  const cursor = statuses.projection.changeCursor()
  const pending = statuses.replacementCount
  if (
    pending === 0 &&
    previous &&
    previous.pending === 0 &&
    statuses.sharesOwner(previous.statuses)
  ) {
    const changed = statuses.projection.changesSince(previous.cursor)
    if (changed) {
      for (const key of changed) {
        place(previous, key, statuses.get(key))
      }
      return { ...previous, statuses, cursor }
    }
  }
  const index: LiveWorkerIndex = {
    statuses,
    cursor,
    pending,
    parentByWorker: new Map(),
    workersByParent: new Map()
  }
  for (const [key, entry] of statuses.entries()) {
    place(index, key, entry)
  }
  return index
}

/** A worker restored after a restart, or silent past the stale window, no longer holds its chat open. */
function hasLiveWorkers(index: LiveWorkerIndex, tabId: string, now: number): boolean {
  for (const key of index.workersByParent.get(tabId) ?? []) {
    const entry = index.statuses.get(key)
    if (entry && entry.state !== 'done' && isAgentStatusFresh(entry, now)) {
      return true
    }
  }
  return false
}

/** A chat whose turn ended keeps its working state while its workers run; ranking keeps needs-input and failure first. */
export function withLiveWorkers<T extends { hasLiveWorking: boolean }>(
  flags: T,
  cache: { workers: LiveWorkerIndex; now: number },
  tabId: string
): T {
  return !flags.hasLiveWorking && hasLiveWorkers(cache.workers, tabId, cache.now)
    ? { ...flags, hasLiveWorking: true }
    : flags
}
