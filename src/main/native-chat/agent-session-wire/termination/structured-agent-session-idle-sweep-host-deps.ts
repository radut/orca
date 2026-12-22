import type { StructuredAgentSessionIdleSweepDeps } from './structured-agent-session-idle-sweep'

/** The host's chat resource settings: the idle stop, and the memory under which new work waits. */
export type StructuredAgentSessionIdleSweepHostDeps = Pick<
  StructuredAgentSessionIdleSweepDeps,
  'intervalMs' | 'idleMs' | 'onTick'
> & {
  /** Read every send and tick; 0 never holds a message for memory. */
  lowMemoryHoldMib?: () => number
}
