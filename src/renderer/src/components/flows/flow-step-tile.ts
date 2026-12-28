import type { AgentWallTileState } from '@/components/agent-wall/AgentWallTile'
import type { AgentDotState } from '@/components/agent/status/AgentStateDot'
import type {
  FlowRunState,
  FlowRunStepView,
  FlowStepState
} from '../../../../shared/flows/flow-run-types'

/** How a step's state draws on the shared agent tile. */
export const FLOW_STEP_TILE: Record<
  FlowStepState,
  { state: AgentWallTileState; dot: AgentDotState }
> = {
  waiting: { state: 'idle', dot: 'idle' },
  working: { state: 'working', dot: 'working' },
  needs_you: { state: 'attention', dot: 'waiting' },
  done: { state: 'done', dot: 'done' },
  failed: { state: 'failed', dot: 'failed' },
  skipped: { state: 'idle', dot: 'interrupted' }
}

/** Steps grouped into columns: side-by-side steps share a column. */
export function flowStepColumns(steps: readonly FlowRunStepView[]): FlowRunStepView[][] {
  const columns: FlowRunStepView[][] = []
  for (const step of steps) {
    ;(columns[step.depth] ??= []).push(step)
  }
  return columns.filter(Boolean)
}

export function flowRunIsLive(state: FlowRunState): boolean {
  return state === 'running' || state === 'needs_you'
}
