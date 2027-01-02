import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import type { OrchestrationSessionWorker } from '#shared/orchestration-session-workers'

export type RunTask = RpcResultByMethod['orchestration.taskList']['tasks'][number]

/** `unknown`: its worker's paired host is out of contact, which is never read as a failure. */
export type RunTaskState =
  | 'waiting'
  | 'ready'
  | 'running'
  | 'needsAnswer'
  | 'done'
  | 'failed'
  | 'unknown'

export type RunTaskRow = {
  id: string
  title: string
  state: RunTaskState
  /** Titles of the tasks it waits on, in the order the coordinator named them. */
  deps: string[]
  worker: OrchestrationSessionWorker | null
}

function runTaskTitle(task: Pick<RunTask, 'id' | 'task_title' | 'display_name'>): string {
  return task.task_title?.trim() || task.display_name?.trim() || task.id
}

function parseDeps(deps: string | undefined): string[] {
  if (!deps) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(deps)
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

function runTaskState(task: RunTask, worker: OrchestrationSessionWorker | null): RunTaskState {
  switch (task.status) {
    case 'completed':
      return 'done'
    case 'failed':
      return 'failed'
    case 'blocked':
      return 'needsAnswer'
    case 'pending':
      return 'waiting'
    case 'dispatched':
      if (worker?.pendingQuestion) {
        return 'needsAnswer'
      }
      return worker?.state === 'unverifiable' ? 'unknown' : 'running'
    default:
      // A ready task whose last attempt failed waits for its coordinator to retry it.
      return task.failed_attempt_status ? 'failed' : 'ready'
  }
}

/** One row per task of the run, in creation order, each with its newest worker from the chat's feed. */
export function runTaskRows(
  tasks: readonly RunTask[],
  workers: readonly OrchestrationSessionWorker[]
): RunTaskRow[] {
  const newest = new Map<string, OrchestrationSessionWorker>()
  for (const worker of workers) {
    const seen = newest.get(worker.taskId)
    if (!seen || worker.startedAt > seen.startedAt) {
      newest.set(worker.taskId, worker)
    }
  }
  const titles = new Map(tasks.map((task) => [task.id, runTaskTitle(task)]))
  return tasks.map((task) => {
    const worker = newest.get(task.id) ?? null
    return {
      id: task.id,
      title: runTaskTitle(task),
      state: runTaskState(task, worker),
      deps: parseDeps(task.deps).map((id) => titles.get(id) ?? id),
      worker
    }
  })
}

/** The run the chat's newest worker belongs to, for hosts without `sessionActiveRuns`. */
export function newestWorkerRunId(workers: readonly OrchestrationSessionWorker[]): string | null {
  let newest: OrchestrationSessionWorker | null = null
  for (const worker of workers) {
    if (!newest || worker.startedAt > newest.startedAt) {
      newest = worker
    }
  }
  return newest?.runId ?? null
}
