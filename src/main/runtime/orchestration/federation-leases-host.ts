import type { RuntimeOrchestration } from './runtime-orchestration-contract'

/** A runtime whose orchestration part carries the liveness lease monitor. */
export type FederationLeasesHost = {
  parts: { orchestration: Pick<RuntimeOrchestration, 'getFederationLeases'> }
}
