// Watch a live chat's committed tool-call rows for one agent repeating the same call.
import { createHash } from 'node:crypto'
import { agentJournalItemKey } from '#shared/agent-session/journal/agent-session-journal-item-key'
import type { AgentJournalItemBody } from '#shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalTurnScope } from '#shared/agent-session/journal/agent-session-journal-turn-scope'
import { canonicalJson } from '#shared/json/canonical-json'
import {
  isPollingToolName,
  observeRepeatedToolCall,
  type RepeatedToolCallLane
} from '#shared/agent-session/requests/repeated-tool-calls'
import { journalLifecycleMutationItemId } from '../../agent-session-journal/writing/journal-lifecycle-mutation'
import type {
  JournalStepOutcome,
  JournalWriterStep
} from '../../agent-session-journal/writing/journal-writer-step'

type StepRow = {
  key: string
  body: AgentJournalItemBody
  agentId?: string
  turnScope: AgentJournalTurnScope
}

const ROOT_LANE = ''
// A revision can omit its producer, so recent rows remember whose lane they are in.
const REMEMBERED_ROWS = 64

const shortHash = (text: string): string =>
  createHash('sha256').update(text).digest('hex').slice(0, 16)

function rowsOfStep(step: JournalWriterStep): StepRow[] {
  switch (step.kind) {
    case 'item':
      return [{ key: agentJournalItemKey(step.identity), body: step.body, ...step.options }]
    case 'resolved-item': {
      const { resolution, options } = step
      return 'identity' in resolution && 'body' in resolution
        ? [{ key: agentJournalItemKey(resolution.identity), body: resolution.body, ...options }]
        : []
    }
    case 'lifecycle':
      return step.input.mutations.flatMap((mutation) =>
        mutation.kind === 'item'
          ? [
              {
                key: journalLifecycleMutationItemId(mutation),
                body: mutation.body,
                agentId: mutation.linkage?.agentId,
                turnScope: mutation.turnScope
              }
            ]
          : []
      )
    // Orca's own rows and settlements write no agent's tool calls.
    case 'creation-fact':
    case 'settlement':
      return []
  }
}

function turnOf(scope: AgentJournalTurnScope): string {
  return scope.kind === 'turn' ? `turn:${scope.turnItemId}` : scope.kind
}

export type RepeatedToolCallAlert = { agentId?: string }

/** O(1) per row; keeps hashes only, and lives as long as the chat's bound sink. */
export function createRepeatedToolCallWatch(onRepeated: (alert: RepeatedToolCallAlert) => void) {
  const lanes = new Map<string, RepeatedToolCallLane>()
  const laneOfRow = new Map<string, string>()
  const see = (row: StepRow): void => {
    const { body } = row
    if (body.kind === 'message' && body.role === 'user' && !row.agentId) {
      lanes.clear()
      return
    }
    if (body.kind !== 'tool-call') {
      return
    }
    const item = shortHash(row.key)
    const laneKey = row.agentId ?? laneOfRow.get(item) ?? ROOT_LANE
    laneOfRow.delete(item)
    laneOfRow.set(item, laneKey)
    if (laneOfRow.size > REMEMBERED_ROWS) {
      laneOfRow.delete(laneOfRow.keys().next().value!)
    }
    const next = observeRepeatedToolCall(lanes.get(laneKey), {
      item,
      turn: turnOf(row.turnScope),
      polling: isPollingToolName(body.name),
      call: shortHash(`${body.name}\0${canonicalJson(body.input)}`),
      ...(body.state !== 'running' && body.output ? { output: body.output.digest } : {})
    })
    if (next.lane) {
      lanes.set(laneKey, next.lane)
    }
    if (next.alert) {
      onRepeated(laneKey === ROOT_LANE ? {} : { agentId: laneKey })
    }
  }
  return (steps: readonly JournalWriterStep[], outcomes: readonly JournalStepOutcome[]): void => {
    try {
      steps.forEach((step, index) => {
        if (outcomes[index]?.kind === 'committed') {
          for (const row of rowsOfStep(step)) {
            see(row)
          }
        }
      })
    } catch (error) {
      // A heads-up must never cost the chat its writes.
      console.warn('[agent-session] repeated tool call watch failed', error)
    }
  }
}
