import type { AgentSessionTurnCompletion } from '../../../../shared/agent-session/view/agent-session-turn-completion-wire'

export type TurnCompletionContextDeps = {
  /** The chat's agent offers /compact. */
  offersCompact?: (sessionId: string) => boolean
}

/** The completion's context reading; absent when the agent reported none. */
export function turnCompletionContext(
  deps: TurnCompletionContextDeps,
  sessionId: string,
  percentage: number | undefined
): Pick<AgentSessionTurnCompletion, 'context'> {
  if (percentage === undefined) {
    return {}
  }
  const compact = deps.offersCompact?.(sessionId) === true
  return { context: { percentage, ...(compact ? { compact: true as const } : {}) } }
}
