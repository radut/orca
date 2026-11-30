import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcEnvelopeMeta, RpcRequest, RpcResponse } from '../core'
import type { RpcDispatchStreamingOptions } from './dispatcher-stream-options'
import { errorResponse } from '../responses/rpc-response'
import { admitCoordinatorEpoch } from '../../orchestration/db/federation/coordinator-epoch-store'
import {
  COORDINATOR_EPOCH_STALE_ERROR_CODE,
  isCoordinatorEpoch
} from '../../../../shared/remote-runtime/rpc/coordinator-epoch'

// Terms this process already followed, per coordinator identity: an absent term is refused once one is known,
// without opening the orchestration DB on hosts that never coordinate.
const followedTerms = new WeakMap<OrcaRuntimeService, Map<string, number>>()

function followedTermsOf(runtime: OrcaRuntimeService): Map<string, number> {
  let terms = followedTerms.get(runtime)
  if (!terms) {
    terms = new Map()
    followedTerms.set(runtime, terms)
  }
  return terms
}

function staleTermResponse(
  request: RpcRequest,
  meta: RpcEnvelopeMeta,
  highestEpoch: number,
  sent: string
): RpcResponse {
  return errorResponse(
    request.id,
    meta,
    COORDINATOR_EPOCH_STALE_ERROR_CODE,
    `This host already follows coordinator term ${highestEpoch}; ${sent} is no longer the leader. Nothing was run.`,
    { highestEpoch, effectsApplied: false }
  )
}

/**
 * Refuses, before any handler runs, a call from a coordinator replica whose leader term is older than one this host
 * already served, so an ex-leader that lost its lease can't start, stop, ack or move anything even once.
 * Only paired runtimes coordinate. A call without a term is admitted unless this process already followed a term of
 * that coordinator identity (an Orca without terms holding a replicated identity must not slip past).
 */
export function coordinatorEpochFence(
  runtime: OrcaRuntimeService,
  request: RpcRequest,
  options: RpcDispatchStreamingOptions | undefined,
  meta: RpcEnvelopeMeta
): RpcResponse | null {
  if (options?.clientKind !== 'runtime') {
    return null
  }
  const homeFingerprint = options.authenticatedCallerFingerprint
  if (request.coordinatorEpoch === undefined) {
    const followed = homeFingerprint ? followedTermsOf(runtime).get(homeFingerprint) : undefined
    return followed ? staleTermResponse(request, meta, followed, 'a call without a term') : null
  }
  if (!homeFingerprint || !isCoordinatorEpoch(request.coordinatorEpoch)) {
    return errorResponse(
      request.id,
      meta,
      'bad_request',
      'A coordinator term must be a positive integer sent over a paired connection. Nothing was run.'
    )
  }
  let admission: ReturnType<typeof admitCoordinatorEpoch>
  try {
    admission = admitCoordinatorEpoch(
      runtime.getOrchestrationDb(),
      homeFingerprint,
      request.coordinatorEpoch
    )
  } catch (error) {
    console.error('[orchestration] Could not record the coordinator term', error)
    return errorResponse(
      request.id,
      meta,
      'coordinator_epoch_unverifiable',
      'This host could not check the coordinator term, so it ran nothing. Retry shortly.'
    )
  }
  followedTermsOf(runtime).set(homeFingerprint, admission.highestEpoch)
  if (!admission.admitted) {
    return staleTermResponse(
      request,
      meta,
      admission.highestEpoch,
      `term ${request.coordinatorEpoch}`
    )
  }
  if (admission.raised) {
    console.info(`[orchestration] Following coordinator term ${admission.highestEpoch}`)
  }
  return null
}
