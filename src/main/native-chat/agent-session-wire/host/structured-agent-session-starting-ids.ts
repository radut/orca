import type { StructuredAgentSessionHostRuntimeState } from './structured-agent-session-host-runtime-state'

/** Chats starting an agent, counting acquisitions not yet in a start flight. */
export function startingSessionIds(
  runtimeState: Pick<StructuredAgentSessionHostRuntimeState, 'startFlights' | 'acquireAborts'>
): string[] {
  return [
    ...new Set([
      ...runtimeState.startFlights.startingSessionIds(),
      ...runtimeState.acquireAborts.activeSessionIds()
    ])
  ]
}
