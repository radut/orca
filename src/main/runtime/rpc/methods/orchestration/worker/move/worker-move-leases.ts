// The liveness side's lease monitor (`runtime.getFederationLeases()`), used here only where the
// runtime has it, so moves and resumes work on builds without lease monitoring.

export type LeaseResolution =
  | { kind: 'moving' }
  | { kind: 'replaced'; replacementDispatchId: string }
  | { kind: 'resumed' }
  | { kind: 'abandoned' }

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
  resolve: (dispatchId: string, resolution: LeaseResolution) => boolean
  subscribe: (listener: (event: unknown) => void, options?: { replayLost?: boolean }) => () => void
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
    typeof Reflect.get(value, 'subscribe') === 'function'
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
