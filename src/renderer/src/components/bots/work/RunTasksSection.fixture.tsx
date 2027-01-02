import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { OrchestrationSessionWorker } from '#shared/orchestration-session-workers'
import { RunTasksSection } from './RunTasksSection'
import { runTaskRows, type RunTask } from './run-tasks'

const NOW = Date.UTC(2026, 0, 15, 14, 30)

function task(id: string, title: string, status: string, extra: Partial<RunTask> = {}): RunTask {
  return { id, spec: title, task_title: title, status, ...extra }
}

function worker(
  taskId: string,
  extra: Partial<OrchestrationSessionWorker> = {}
): OrchestrationSessionWorker {
  return {
    dispatchId: `ctx_${taskId}`,
    taskId,
    runId: 'run_1',
    title: taskId,
    agent: 'claude',
    state: 'working',
    liveness: 'live',
    host: 'local',
    worktreeId: 'wt_1',
    paneKey: 'tab_1:leaf_1',
    chatSessionId: null,
    startedAt: NOW - 20 * 60_000,
    settledAt: null,
    ...extra
  }
}

const TASKS: RunTask[] = [
  task('task_schema', 'Draft the settings schema', 'completed'),
  task('task_api', 'Add the read endpoint', 'dispatched', { deps: '["task_schema"]' }),
  task('task_ui', 'Build the settings page', 'dispatched', { deps: '["task_schema"]' }),
  task('task_remote', 'Run the migration on the paired server', 'dispatched'),
  task('task_docs', 'Write the release note', 'pending', { deps: '["task_api","task_ui"]' }),
  task('task_lint', 'Fix the lint baseline', 'ready'),
  task('task_old', 'Port the legacy importer', 'failed')
]

const WORKERS: OrchestrationSessionWorker[] = [
  worker('task_schema', { state: 'completed', settledAt: NOW - 10 * 60_000 }),
  worker('task_api', {
    progressNote: 'Endpoint wired; running the focused tests',
    progressUpdatedAt: NOW - 3 * 60_000
  }),
  worker('task_ui', { pendingQuestion: true, activity: 'done' }),
  worker('task_remote', { state: 'unverifiable', liveness: 'unverifiable', host: 'remote' }),
  worker('task_old', { state: 'failed', settledAt: NOW - 30 * 60_000 })
]

export const run = defineFixture({
  width: 320,
  render: () => (
    <RunTasksSection
      read={{ kind: 'ready', runId: 'run_1', tasks: TASKS }}
      rows={runTaskRows(TASKS, WORKERS)}
      onOpen={() => {}}
    />
  )
})

export const loading = defineFixture({
  width: 320,
  render: () => <RunTasksSection read={{ kind: 'loading' }} rows={[]} />
})

export const empty = defineFixture({
  width: 320,
  render: () => <RunTasksSection read={{ kind: 'ready', runId: 'run_1', tasks: [] }} rows={[]} />
})

export const error = defineFixture({
  width: 320,
  render: () => <RunTasksSection read={{ kind: 'error' }} rows={[]} />
})
