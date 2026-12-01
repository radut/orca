import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import {
  installCoordinatorTermFromEnv,
  ORCA_COORDINATOR_EPOCH_ENV
} from './coordinator-term-config'
import { announceCoordinatorTerm } from './coordinator-term-announce'
import {
  configureCoordinatorTermFence,
  ORCA_COORDINATOR_FENCE_FILE_ENV
} from './coordinator-term-fence'
import {
  ORCA_COORDINATOR_STATUS_FILE_ENV,
  watchCoordinatorStatusFile
} from './coordinator-term-status'

/**
 * Applies this process's leader term to the host transport of `orca serve` (orcad or the Electron runtime): every
 * host call then carries the term, and the term is announced to every paired host at start. Inert unless the
 * environment sets ORCA_COORDINATOR_EPOCH. Never called by the CLI or a renderer, which inherit the env.
 */
export function withCoordinatorTerm(
  transport: OrchestrationEnvironmentTransport
): OrchestrationEnvironmentTransport {
  const term = installCoordinatorTermFromEnv()
  const statusFile = process.env[ORCA_COORDINATOR_STATUS_FILE_ENV]?.trim()
  if (term && statusFile) {
    watchCoordinatorStatusFile(statusFile)
    // Only an elected replica registers; without it the fleet view shows a single coordinator.
    setCoordinatorReplicaStatusProvider(
      () => coordinatorTermReplicaStatus() ?? { mode: 'unavailable' }
    )
  }
  if (term && !term.leaseFile) {
    // A fixed term (no election): the hosts' quorum may fence it, and only their answers clear it.
    configureCoordinatorTermFence({
      epoch: term.epoch,
      fenceFile: process.env[ORCA_COORDINATOR_FENCE_FILE_ENV]?.trim() || undefined,
      reprobe: () => announceCoordinatorTerm(transport, term.epoch, term.announceFile)
    })
  }
  if (term) {
    setImmediate(() => {
      announceCoordinatorTerm(transport, term.epoch, term.announceFile).catch((error: unknown) => {
        console.error('[orchestration] Could not announce the coordinator term', error)
      })
    })
  }
  return transport
}

/** The Electron runtime also backs the interactive desktop app, which never coordinates as a replica. */
export function coordinatorTermForServeMode(
  serveMode: boolean,
  transport: OrchestrationEnvironmentTransport
): OrchestrationEnvironmentTransport {
  if (serveMode) {
    return withCoordinatorTerm(transport)
  }
  if (process.env[ORCA_COORDINATOR_EPOCH_ENV]?.trim()) {
    console.warn(
      `[orchestration] Ignoring ${ORCA_COORDINATOR_EPOCH_ENV}: only orca serve coordinates as an elected replica, not the desktop app.`
    )
  }
  return transport
}
