import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcContext } from '../../rpc/core'
import { OrchestrationError } from '../orchestration-error'
import { remoteForwardKey } from '../federation/remote-owned/remote-forward-caller'
import { getRemoteDispatch } from '../db/remote-owned/remote-dispatch-records'
import { serverSupports } from '../federation/remote-owned/remote-owned-capabilities'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'
import { ORCHESTRATION_WORKER_ATTACH_RUNTIME_CAPABILITY } from '../../../../shared/orchestration/orchestration-runtime-capabilities'
import {
  DEFAULT_WORKER_ATTACH_ROLE,
  WORKER_ATTACH_ROLES
} from '../../../../shared/orchestration/workers/worker-attach-contract'
import { checkStartTarget } from './host-start-target'
import { readHostLeaseStates } from './host-lease-states'
import { paramsFor, placeOnNamedHost, type PlacedStart } from './host-named-placement'
import { startNeeds } from './host-start-needs'
import { projectKeysOf, projectKeysOfDispatch } from './project-worker-limit'

type Values = Record<string, unknown>

function refused(message: string): OrchestrationError {
  return new OrchestrationError('placement_refused', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

/** The host that owns a worker's worktree: the paired server running it, or this Orca. */
export function parentHost(runtime: OrcaRuntimeService, parentId: string): string {
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const remote = getRemoteDispatch(db, parentId)
  if (remote) {
    return remote.environment_id
  }
  if (
    db.dispatches.getDispatchContextById(parentId) &&
    !db.federatedDispatches.getFederatedDispatch(parentId)
  ) {
    return COORDINATOR_HOST_ID
  }
  throw new OrchestrationError(
    'dispatch_not_found',
    `No worker ${parentId} to attach to: --with takes the Dispatch of a worker this Orca started. No effects were applied.`,
    { effectsApplied: false }
  )
}

// A host that is not answering keeps the parent's worktree out of reach: nothing is started there.
const UNREACHABLE = new Set(['suspect', 'away', 'lost', 'left'])

/**
 * `worker-start --with <dispatch>` (arch §10): the agent runs where that worker's worktree is,
 * whatever --on would pick, and only when that host has room for it (its worker cap, budget, live
 * RAM, the project's limit, counted with the parent's project). The host resolves the worktree
 * (or a reviewer's snapshot) itself; this side only places and records the link.
 */
export async function placeAttachedStart(
  runtime: OrcaRuntimeService,
  values: Values,
  ctx: Pick<RpcContext, 'orchestrationCaller' | 'orchestrationCompatibilityEvidence'>,
  requestId: string | undefined
): Promise<PlacedStart> {
  const parentId = String(values.with)
  const role = WORKER_ATTACH_ROLES.find((r) => r === values.role) ?? DEFAULT_WORKER_ATTACH_ROLE
  const environmentId = parentHost(runtime, parentId)
  let name = COORDINATOR_HOST_ID
  if (environmentId !== COORDINATOR_HOST_ID) {
    const lease = readHostLeaseStates(runtime).get(environmentId)
    const agent = typeof values.agent === 'string' ? values.agent : null
    const server = await checkStartTarget(runtime, environmentId, { agent })
    name = server.name
    if (lease && UNREACHABLE.has(lease)) {
      throw refused(`${parentId} runs on ${name}, which is ${lease}; attach once it answers again.`)
    }
    if (!(await serverSupports(runtime, server, ORCHESTRATION_WORKER_ATTACH_RUNTIME_CAPABILITY))) {
      throw refused(`${name} is too old to start agents attached to its workers; update it first.`)
    }
  }
  // A reviewer only reads, so it counts as light work unless it says otherwise.
  const defaults =
    role === 'reviewer' && values.weight === undefined && values.profile === undefined
  const { weight, needs } = startNeeds(defaults ? { ...values, profile: 'light' } : values)
  const db = runtime.parts.orchestration.getOrchestrationDb()
  const from = typeof values.from === 'string' ? values.from : undefined
  const key = remoteForwardKey(runtime, ctx, from, requestId)?.key
  const projectKeys = [
    ...new Set([...projectKeysOfDispatch(db, parentId), ...projectKeysOf(db, values)])
  ]
  const named = await placeOnNamedHost(runtime, {
    environmentId,
    name,
    weight,
    needs,
    key,
    waitMs: typeof values.queueMs === 'number' ? values.queueMs : 0,
    projectKeys
  })
  const ignored =
    typeof values.on === 'string' && values.on !== name && values.on !== environmentId
      ? `--on ${values.on} ignored: an attached agent runs where its worker's worktree is (${name}).`
      : undefined
  return {
    values: paramsFor({ ...values, role }, environmentId),
    release: named.release,
    explanation: {
      ...named.explanation,
      chosen: named.explanation.chosen && {
        ...named.explanation.chosen,
        why: `attached to ${parentId} as ${role}; ${named.explanation.chosen.why}`
      },
      ...(ignored ? { note: ignored } : {})
    },
    key,
    attach: {
      parentDispatchId: parentId,
      role,
      keep: values.keep === true,
      environmentId,
      snapshotCommit: null,
      snapshotPath: null,
      snapshotWorkspaceId: null,
      snapshotSourcePath: null,
      snapshotRef: null
    }
  }
}
