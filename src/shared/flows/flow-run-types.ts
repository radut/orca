import type { FlowStep } from './flow-definition'

/** One try at a step: the Task it made in the Run, or why it could not start. */
export type FlowStepAttempt = {
  /** Null between recording the start and the Task existing; restart resolves it by title. */
  taskId: string | null
  startedAt: number
  error?: string
}

/** A flow run as stored: the steps as they were when it started, and what each step became. */
export type FlowRunRecord = {
  id: string
  flowId: string
  flowName: string
  workspaceId: string
  /** The orchestration Run every step's Task belongs to. */
  runId: string
  /** The Orca-owned coordinator session that started the run's workers. */
  sessionId: string
  steps: FlowStep[]
  startText: string
  createdAt: number
  stoppedAt: number | null
  attempts: Record<string, FlowStepAttempt[]>
}

export type FlowStepState = 'waiting' | 'working' | 'needs_you' | 'done' | 'failed' | 'skipped'

export type FlowRunState = 'running' | 'needs_you' | 'done' | 'failed' | 'stopped'

export type FlowRunStepView = {
  step: FlowStep
  state: FlowStepState
  /** Columns left to right: a step sits one past the deepest step it runs after. */
  depth: number
  taskId: string | null
  dispatchId: string | null
  chatSessionId: string | null
  paneKey: string | null
  worktreeId: string | null
  /** The step's final report, or why it failed; clipped. */
  summary: string | null
  /** The agent's live note, while it works. */
  note: string | null
  attempts: number
  startedAt: number | null
}

export type FlowRunView = {
  id: string
  flowId: string
  flowName: string
  workspaceId: string
  runId: string
  state: FlowRunState
  startText: string
  createdAt: number
  stoppedAt: number | null
  steps: FlowRunStepView[]
}

export type FlowSummary = {
  id: string
  name: string
  workspaceId: string
  stepCount: number
  updatedAt: number
  lastRun: { id: string; state: FlowRunState; createdAt: number } | null
}

export type FlowDraftView =
  | { state: 'working'; dispatchId: string | null; chatSessionId: string | null }
  | { state: 'done'; steps: FlowStep[]; name: string | null }
  | { state: 'failed'; error: string }
