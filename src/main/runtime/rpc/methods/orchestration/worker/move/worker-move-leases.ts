// The liveness side's lease monitor (`runtime.getFederationLeases()`), used here only where the
// runtime has it, so moves and resumes work on builds without lease monitoring.

// Mirrors FederationLeaseResolution of the lease contract; replaced by it where both branches meet.
export type LeaseResolution =
  | { kind: 'moving'; operationId: string; at: string }
  | { kind: 'replaced'; replacementDispatchId: string; at: string }
  | { kind: 'resumed'; at: string }
  | { kind: 'abandoned'; at: string }

export type LeaseEventKind =
  | 'dispatch_lost'
  | 'dispatch_restarted'
  | 'dispatch_recovered'
  | 'dispatch_zombie_seen'

/** The fields of a dispatch lease event a resume acts on; the rest is read from this Orca's rows. */
export type DispatchLeaseEvent = {
  kind: LeaseEventKind
  dispatchId: string
  taskId: string
  environmentId: string
}

export type FederationLeases = {
  /** Compare-and-set; a `moving` lease is settled only with the operation id that took it. */
  resolve: (
    dispatchId: string,
    resolution: LeaseResolution,
    options?: { movingOperationId?: string }
  ) => boolean
  subscribe: (listener: (event: unknown) => void, options?: { replayLost?: boolean }) => () => void
  getDispatchLease: (dispatchId: string) => unknown
}

export function federationLeases(runtime: object): FederationLeases | null {
  const get: unknown = Reflect.get(runtime, 'getFederationLeases')
  if (typeof get !== 'function') {
    return null
  }
  const leases: unknown = get.call(runtime)
  return isFederationLeases(leases) ? leases : null
}

function isFederationLeases(value: unknown): value is FederationLeases {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'resolve') === 'function' &&
    typeof Reflect.get(value, 'subscribe') === 'function' &&
    typeof Reflect.get(value, 'getDispatchLease') === 'function'
  )
}

const EVENT_KINDS: ReadonlySet<string> = new Set([
  'dispatch_lost',
  'dispatch_restarted',
  'dispatch_recovered',
  'dispatch_zombie_seen'
])

/** Reads a lease event's kind and its lease's ids; anything else (server events) is null. */
export function readDispatchLeaseEvent(event: unknown): DispatchLeaseEvent | null {
  const kind = field(event, 'kind')
  const lease = field(event, 'lease')
  const dispatchId = field(lease, 'dispatchId')
  const taskId = field(lease, 'taskId')
  const environmentId = field(lease, 'environmentId')
  if (
    typeof kind !== 'string' ||
    !EVENT_KINDS.has(kind) ||
    typeof dispatchId !== 'string' ||
    typeof taskId !== 'string' ||
    typeof environmentId !== 'string'
  ) {
    return null
  }
  return { kind: leaseEventKind(kind), dispatchId, taskId, environmentId }
}

function leaseEventKind(kind: string): LeaseEventKind {
  switch (kind) {
    case 'dispatch_restarted':
      return 'dispatch_restarted'
    case 'dispatch_recovered':
      return 'dispatch_recovered'
    case 'dispatch_zombie_seen':
      return 'dispatch_zombie_seen'
    default:
      return 'dispatch_lost'
  }
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

/**
 * Takes or settles a Dispatch's lease for a move. True when it holds: the lease was taken, or the
 * Dispatch has no lease to take (never leased, or a build without lease monitoring).
 */
export function claimLease(
  leases: FederationLeases | null,
  dispatchId: string,
  resolution: LeaseResolution,
  movingOperationId?: string
): boolean {
  if (!leases || !leases.getDispatchLease(dispatchId)) {
    return true
  }
  return leases.resolve(dispatchId, resolution, movingOperationId ? { movingOperationId } : {})
}

/** A host that went away (asleep, silent laptop) with its active work, as the lease monitor names it. */
export type ServerAwayEvent = {
  environmentId: string
  awayReason: string | null
  dispatchIds: string[]
}

export function readServerAwayEvent(event: unknown): ServerAwayEvent | null {
  const lease = field(event, 'lease')
  const environmentId = field(lease, 'environmentId')
  const ids = field(event, 'dispatchIds')
  if (field(event, 'kind') !== 'server_away' || typeof environmentId !== 'string') {
    return null
  }
  const awayReason = field(lease, 'awayReason')
  return {
    environmentId,
    awayReason: typeof awayReason === 'string' ? awayReason : null,
    dispatchIds: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : []
  }
}

/** A host that woke with its agents frozen until the coordinator answers each one. */
export function readServerWokeEvent(
  event: unknown
): { environmentId: string; dispatchIds: string[]; wokeAt: Map<string, string> } | null {
  const lease = field(event, 'lease')
  const environmentId = field(lease, 'environmentId')
  const ids = field(event, 'dispatchIds')
  if (field(event, 'kind') !== 'server_woke' || typeof environmentId !== 'string') {
    return null
  }
  const holds = field(lease, 'wakeHolds')
  const wokeAt = new Map<string, string>()
  for (const hold of Array.isArray(holds) ? holds : []) {
    const id = field(hold, 'dispatchId')
    const at = field(hold, 'wokeAt')
    if (typeof id === 'string' && typeof at === 'string') {
      wokeAt.set(id, at)
    }
  }
  return {
    environmentId,
    dispatchIds: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [],
    wokeAt
  }
}
