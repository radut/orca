import { useEffect, useRef, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { OrchestrationSessionWorker } from '#shared/orchestration-session-workers'
import { newestWorkerRunId, type RunTask } from './run-tasks'

/** Task status changes (a dependency finishing, a gate opening) have no event of their own. */
const RUN_TASKS_REFRESH_MS = 10_000

export type RunTasksRead =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; runId: string | null; tasks: readonly RunTask[] }

type KeyedRead = { key: string; read: RunTasksRead }

const LOADING: RunTasksRead = { kind: 'loading' }

async function readRunTasks(
  target: RuntimeClientTarget,
  sessionId: string,
  fallbackRunId: string | null
): Promise<RunTasksRead> {
  // Older hosts lack sessionActiveRuns; the newest worker's run stands in.
  const active = await callRuntimeRpc(
    target,
    'orchestration.sessionActiveRuns',
    { sessionId },
    { background: true }
  ).catch(() => null)
  const runId = active?.runIds[0] ?? fallbackRunId
  if (!runId) {
    return { kind: 'ready', runId: null, tasks: [] }
  }
  const listed = await callRuntimeRpc(
    target,
    'orchestration.taskList',
    { run: runId, brief: true },
    { background: true }
  )
  return { kind: 'ready', runId, tasks: listed.tasks }
}

/** The tasks of the run a chat coordinates, re-read as its workers change and on a slow timer while shown.
 *  Read only: it never takes or marks the coordinator's mail. */
export function useRunTasks(
  target: RuntimeClientTarget,
  sessionId: string | null,
  workers: readonly OrchestrationSessionWorker[]
): RunTasksRead {
  const key = sessionId ? `${JSON.stringify(target)}\n${sessionId}` : ''
  const [state, setState] = useState<KeyedRead>({ key, read: LOADING })
  const request = useRef(0)
  const fallbackRunId = newestWorkerRunId(workers)
  useEffect(() => {
    if (!sessionId) {
      return
    }
    const refresh = (): void => {
      const id = ++request.current
      readRunTasks(target, sessionId, fallbackRunId).then(
        (read) => {
          if (id === request.current) {
            setState({ key, read })
          }
        },
        () => {
          if (id === request.current) {
            // A failed refresh keeps the list it already shows.
            setState((prev) =>
              prev.key === key && prev.read.kind === 'ready'
                ? prev
                : { key, read: { kind: 'error' } }
            )
          }
        }
      )
    }
    return installWindowVisibilityInterval({
      run: refresh,
      intervalMs: RUN_TASKS_REFRESH_MS,
      slowWhileUnfocused: true
    })
    // The feed hands out a new array only when a worker changed, so a change re-reads at once.
  }, [key, target, sessionId, fallbackRunId, workers])
  return state.key === key ? state.read : LOADING
}
