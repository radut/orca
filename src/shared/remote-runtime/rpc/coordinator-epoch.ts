// One coordinator identity may run as several replicas, one leader at a time. Each leader term has an epoch; every
// request this process sends to a paired host carries it, and hosts refuse a term lower than the highest they saw.

export const COORDINATOR_EPOCH_STALE_ERROR_CODE = 'coordinator_epoch_stale'

export type CoordinatorTerm = {
  readonly epoch: number
  /** Throws once this process may no longer send `method` as the leader of `epoch`. */
  readonly assertLeader?: (method: string) => void
}

let configuredTerm: CoordinatorTerm | undefined

export function isCoordinatorEpoch(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
}

/** Set once at startup by `orca serve` coordinating as a replica; never by the CLI, the renderer or other clients. */
export function configureCoordinatorTerm(term: CoordinatorTerm): void {
  if (!isCoordinatorEpoch(term.epoch)) {
    throw new Error(`Coordinator epoch must be a positive integer, got ${String(term.epoch)}.`)
  }
  if (configuredTerm && configuredTerm.epoch !== term.epoch) {
    throw new Error(
      'A coordinator term is fixed for the life of the process; restart to change it.'
    )
  }
  configuredTerm = term
}

export function configuredCoordinatorEpoch(): number | undefined {
  return configuredTerm?.epoch
}

/** The epoch to stamp on an outgoing host request for `method`, after proving this process may still send it. */
export function outgoingCoordinatorEpoch(method: string): number | undefined {
  if (!configuredTerm) {
    return undefined
  }
  configuredTerm.assertLeader?.(method)
  return configuredTerm.epoch
}

export function resetCoordinatorTermForTests(): void {
  configuredTerm = undefined
}

/** A replica that learns it is no longer the leader exits with this code; its supervisor restarts it as a standby.
 *  Distinct from 75, which pool recipes use for "no capacity". */
export const COORDINATOR_SELF_FENCE_EXIT_CODE = 86
