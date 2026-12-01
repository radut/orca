import { z } from 'zod'
import { lazyZodSchema } from '../../../../../../../shared/schema/lazy-zod-schema'
import type { OrcaRuntimeService } from '../../../../../orca-runtime'

// The liveness side's lease monitor (`getFederationLeases`), used only where the runtime has it, so
// moves and resumes work on builds without lease monitoring. Mirrors its contract; replaced by the
// contract's own types where both branches meet.

export type LeaseResolution =
  | { kind: 'moving'; operationId: string; at: string }
  | { kind: 'replaced'; replacementDispatchId: string; at: string }
  | { kind: 'resumed'; at: string }
  | { kind: 'abandoned'; at: string }

export type LeasedServer = { environmentId: string; state: string }
export type DispatchLease = { state: string; resolution: unknown }

export type FederationLeases = {
  /** Compare-and-set; a `moving` lease is settled only with the operation id that took it. */
  resolve: (
    dispatchId: string,
    resolution: LeaseResolution,
    options?: { movingOperationId?: string }
  ) => boolean
  subscribe: (listener: (event: unknown) => void, options?: { replayLost?: boolean }) => () => void
  getDispatchLease: (dispatchId: string) => DispatchLease | null | undefined
  list: () => { servers: readonly LeasedServer[] }
}

/** The runtime as move and resume see it: the lease monitor when this build has one. */
export type LeaseHost = Pick<OrcaRuntimeService, 'getOrchestrationDb'> & {
  getFederationLeases?: () => FederationLeases
}

export function federationLeases(runtime: LeaseHost): FederationLeases | null {
  return runtime.getFederationLeases?.() ?? null
}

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

const DispatchEvent = lazyZodSchema(() =>
  z.object({
    kind: z.enum([
      'dispatch_lost',
      'dispatch_restarted',
      'dispatch_recovered',
      'dispatch_zombie_seen'
    ]),
    lease: z.object({
      dispatchId: z.string().min(1),
      taskId: z.string().min(1),
      environmentId: z.string().min(1)
    })
  })
)

/** Reads a lease event about one dispatch; anything else (server events) is null. */
export function readDispatchLeaseEvent(event: unknown): DispatchLeaseEvent | null {
  const parsed = DispatchEvent.safeParse(event)
  return parsed.success ? { kind: parsed.data.kind, ...parsed.data.lease } : null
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
  const lease = leases?.getDispatchLease(dispatchId)
  if (!leases || !lease) {
    return true
  }
  // A move sent again after it failed already holds the lease under its own operation.
  if (resolution.kind === 'moving' && movingOperationOf(lease) === resolution.operationId) {
    return true
  }
  return leases.resolve(dispatchId, resolution, movingOperationId ? { movingOperationId } : {})
}

const MovingResolution = lazyZodSchema(() =>
  z.object({ kind: z.literal('moving'), operationId: z.string() })
)

/** The operation holding a lease as `moving`, if one is. */
export function movingOperationOf(lease: DispatchLease): string | null {
  const parsed = MovingResolution.safeParse(lease.resolution)
  return parsed.success ? parsed.data.operationId : null
}

/** A host that went away (asleep, silent laptop) with its active work, as the lease monitor names it. */
export type ServerAwayEvent = {
  environmentId: string
  awayReason: string | null
  dispatchIds: string[]
}

const AwayEvent = lazyZodSchema(() =>
  z.object({
    kind: z.literal('server_away'),
    lease: z.object({
      environmentId: z.string().min(1),
      awayReason: z.string().nullable().optional()
    }),
    dispatchIds: z.array(z.string()).optional()
  })
)

export function readServerAwayEvent(event: unknown): ServerAwayEvent | null {
  const parsed = AwayEvent.safeParse(event)
  return parsed.success
    ? {
        environmentId: parsed.data.lease.environmentId,
        awayReason: parsed.data.lease.awayReason ?? null,
        dispatchIds: parsed.data.dispatchIds ?? []
      }
    : null
}

const WokeEvent = lazyZodSchema(() =>
  z.object({
    kind: z.literal('server_woke'),
    lease: z.object({
      environmentId: z.string().min(1),
      wakeHolds: z.array(z.object({ dispatchId: z.string(), wokeAt: z.string() })).optional()
    }),
    dispatchIds: z.array(z.string()).optional()
  })
)

/** A host that woke with its agents frozen until the coordinator answers each one. */
export function readServerWokeEvent(
  event: unknown
): { environmentId: string; dispatchIds: string[]; wokeAt: Map<string, string> } | null {
  const parsed = WokeEvent.safeParse(event)
  if (!parsed.success) {
    return null
  }
  const holds = parsed.data.lease.wakeHolds ?? []
  return {
    environmentId: parsed.data.lease.environmentId,
    dispatchIds: parsed.data.dispatchIds ?? [],
    wokeAt: new Map(holds.map((hold) => [hold.dispatchId, hold.wokeAt]))
  }
}
