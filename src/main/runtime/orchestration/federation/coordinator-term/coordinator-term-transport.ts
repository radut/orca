import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import { installCoordinatorTermFromEnv } from './coordinator-term-config'
import { announceCoordinatorTerm } from './coordinator-term-announce'

/**
 * Applies this process's leader term to the host transport of `orca serve` (orcad or the Electron runtime): every
 * host call then carries the term, and the term is announced to every paired host at start. Inert unless the
 * environment sets ORCA_COORDINATOR_EPOCH. Never called by the CLI or a renderer, which inherit the env.
 */
export function withCoordinatorTerm(
  transport: OrchestrationEnvironmentTransport
): OrchestrationEnvironmentTransport {
  const term = installCoordinatorTermFromEnv()
  if (term) {
    setImmediate(() => {
      announceCoordinatorTerm(transport, term.epoch, term.announceFile).catch((error: unknown) => {
        console.error('[orchestration] Could not announce the coordinator term', error)
      })
    })
  }
  return transport
}
