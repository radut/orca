import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcEnvelopeMeta, RpcRequest, RpcResponse } from '../core'
import type { RpcDispatchStreamingOptions } from './dispatcher-stream-options'
import { errorResponse } from '../responses/rpc-response'
import {
  admitCoordinatorEpoch,
  readHighestEpoch
} from '../../orchestration/db/federation/coordinator-epoch-store'
import {
  COORDINATOR_EPOCH_STALE_ERROR_CODE,
  isCoordinatorEpoch
} from '../../../../shared/remote-runtime/rpc/coordinator-epoch'

// The highest term per coordinator identity as recorded on disk; this process is the table's only writer, so the
// cache stays exact once loaded and only a higher term needs the durable write.
const followedTerms = new WeakMap<OrcaRuntimeService, Map<string, number>>()

function followedTermsOf(runtime: OrcaRuntimeService): Map<string, number> {
  let terms = followedTerms.get(runtime)
  if (!terms) {
    terms = new Map()
    followedTerms.set(runtime, terms)
  }
  return terms
}

/** Read once per identity and process; undefined when the record can't be read (the call is refused). */
function knownHighestTerm(
  runtime: OrcaRuntimeService,
  homeFingerprint: string
): number | undefined {
  const terms = followedTermsOf(runtime)
  const cached = terms.get(homeFingerprint)
  if (cached !== undefined) {
    return cached
  }
  try {
    const highest = readHighestEpoch(runtime.getOrchestrationDb(), homeFingerprint)
    terms.set(homeFingerprint, highest)
    return highest
  } catch (error) {
    console.error('[orchestration] Could not read recorded coordinator terms', error)
    return undefined
  }
}

function unverifiableTermResponse(request: RpcRequest, meta: RpcEnvelopeMeta): RpcResponse {
  return errorResponse(
    request.id,
    meta,
    'coordinator_epoch_unverifiable',
    'This host could not check the coordinator term, so it ran nothing. Retry shortly.'
  )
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
 * Only paired runtimes coordinate. A call without a term is admitted only while no term of that coordinator identity
 * was ever recorded here (an Orca without terms holding a replicated identity must not slip past, also after a
 * host restart).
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
    if (!homeFingerprint) {
      return null
    }
    const highest = knownHighestTerm(runtime, homeFingerprint)
    if (highest === undefined) {
      return unverifiableTermResponse(request, meta)
    }
    return highest > 0 ? staleTermResponse(request, meta, highest, 'a call without a term') : null
  }
  if (!homeFingerprint || !isCoordinatorEpoch(request.coordinatorEpoch)) {
    return errorResponse(
      request.id,
      meta,
      'bad_request',
      'A coordinator term must be a positive integer sent over a paired connection. Nothing was run.'
    )
  }
  const cached = followedTermsOf(runtime).get(homeFingerprint)
  if (cached !== undefined && request.coordinatorEpoch <= cached) {
    return request.coordinatorEpoch === cached
      ? null
      : staleTermResponse(request, meta, cached, `term ${request.coordinatorEpoch}`)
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
    return unverifiableTermResponse(request, meta)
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
