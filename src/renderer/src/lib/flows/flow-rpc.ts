import { useAppStore } from '@/store/index'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { runtimeEnvironmentIdForWorkspaceOwner } from '@/lib/workspace/ownership/resolve-owner'
import { runtimeTargetForOwnerEnvironment } from '@/runtime/rpc/targets/runtime-client-target'
import type { RpcMethodName } from '../../../../shared/rpc-contract/rpc-params-catalog.generated'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { Flow, FlowInput } from '../../../../shared/flows/flow-definition'
import type {
  FlowDraftView,
  FlowRunView,
  FlowSummary
} from '../../../../shared/flows/flow-run-types'

/** The host that runs a workspace, and so stores and runs the flows that work in it. */
export function flowTargetForWorkspace(workspaceId: string): RuntimeClientTarget | null {
  const owner = runtimeEnvironmentIdForWorkspaceOwner(useAppStore.getState(), { workspaceId })
  return owner.kind === 'resolved' ? runtimeTargetForOwnerEnvironment(owner.environmentId) : null
}

export function flowTargetKey(target: RuntimeClientTarget): string {
  return target.kind === 'environment' ? target.environmentId : 'local'
}

const call = <T>(
  target: RuntimeClientTarget,
  method: RpcMethodName,
  params?: unknown
): Promise<T> => callRuntimeRpc<T>(target, method, params, { timeoutMs: 30_000 })

export const flowRpc = {
  list: (target: RuntimeClientTarget) =>
    call<{ flows: FlowSummary[] }>(target, 'flows.list').then((r) => r.flows),
  get: (target: RuntimeClientTarget, id: string) =>
    call<{ flow: Flow; runs: FlowRunView[] }>(target, 'flows.get', { id }),
  save: (target: RuntimeClientTarget, id: string | undefined, flow: FlowInput) =>
    call<{ flow: Flow }>(target, 'flows.save', { ...(id ? { id } : {}), flow }).then((r) => r.flow),
  remove: (target: RuntimeClientTarget, id: string) => call(target, 'flows.delete', { id }),
  run: (target: RuntimeClientTarget, id: string, startText: string) =>
    call<{ run: FlowRunView }>(target, 'flows.run', { id, startText }).then((r) => r.run),
  show: (target: RuntimeClientTarget, runId: string) =>
    call<{ run: FlowRunView }>(target, 'flows.runShow', { runId }).then((r) => r.run),
  stop: (target: RuntimeClientTarget, runId: string) =>
    call<{ run: FlowRunView }>(target, 'flows.runStop', { runId }).then((r) => r.run),
  retry: (target: RuntimeClientTarget, runId: string, stepId: string) =>
    call<{ run: FlowRunView }>(target, 'flows.stepRetry', { runId, stepId }).then((r) => r.run),
  continueStep: (target: RuntimeClientTarget, runId: string, stepId: string) =>
    call<{ run: FlowRunView }>(target, 'flows.stepContinue', { runId, stepId }).then((r) => r.run),
  draft: (
    target: RuntimeClientTarget,
    params: { workspaceId: string; agent: string; agents: string[]; description: string }
  ) => call<{ draftId: string }>(target, 'flows.draft', params).then((r) => r.draftId),
  draftShow: (target: RuntimeClientTarget, draftId: string) =>
    call<{ draft: FlowDraftView }>(target, 'flows.draftShow', { draftId }).then((r) => r.draft)
}
