import { defineMethod } from '../core'
import {
  FlowDraftIdParams,
  FlowDraftStartParams,
  FlowIdParams,
  FlowRunIdParams,
  FlowRunStartParams,
  FlowRunStepParams,
  FlowSaveParams
} from '../../../../shared/rpc-contract/flows/flow-params'
import type { FlowSummary } from '../../../../shared/flows/flow-run-types'
import { flowServices } from '../../../flows/flow-runtime'

export const FLOW_METHODS = [
  defineMethod({
    name: 'flows.list',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) => {
      const { runner } = await flowServices(runtime)
      const flows = await Promise.all(
        runner.store.listFlows().map(async (flow): Promise<FlowSummary> => {
          const last = runner.store.listRuns(flow.id)[0]
          const lastView = last ? await runner.view(last.id).catch(() => null) : null
          return {
            id: flow.id,
            name: flow.name,
            workspaceId: flow.workspaceId,
            stepCount: flow.steps.length,
            updatedAt: flow.updatedAt,
            lastRun: lastView
              ? { id: lastView.id, state: lastView.state, createdAt: lastView.createdAt }
              : null
          }
        })
      )
      return { flows }
    }
  }),
  defineMethod({
    name: 'flows.get',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowIdParams,
    handler: async (params, { runtime }) => {
      const { runner } = await flowServices(runtime)
      const flow = runner.store.getFlow(params.id)
      if (!flow) {
        throw new Error('This flow no longer exists.')
      }
      const runs = await Promise.all(
        runner.store.listRuns(flow.id).map((run) => runner.view(run.id))
      )
      return { flow, runs }
    }
  }),
  defineMethod({
    name: 'flows.save',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowSaveParams,
    handler: async (params, { runtime }) => ({
      flow: (await flowServices(runtime)).runner.store.saveFlow(params.id, params.flow)
    })
  }),
  defineMethod({
    name: 'flows.delete',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowIdParams,
    handler: async (params, { runtime }) => {
      await (await flowServices(runtime)).runner.deleteFlow(params.id)
      return { ok: true }
    }
  }),
  defineMethod({
    name: 'flows.run',
    requires: ['accounts'],
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowRunStartParams,
    handler: async (params, { runtime }) => {
      const { runner } = await flowServices(runtime)
      const flow = runner.store.getFlow(params.id)
      if (!flow) {
        throw new Error('This flow no longer exists.')
      }
      return { run: await runner.start(flow, params.startText?.trim() ?? '') }
    }
  }),
  defineMethod({
    name: 'flows.runShow',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowRunIdParams,
    // Showing a run also starts what it allows, in case a change went unnoticed.
    handler: async (params, { runtime }) => ({
      run: await (await flowServices(runtime)).runner.advance(params.runId)
    })
  }),
  defineMethod({
    name: 'flows.runStop',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowRunIdParams,
    handler: async (params, { runtime }) => ({
      run: await (await flowServices(runtime)).runner.stop(params.runId)
    })
  }),
  defineMethod({
    name: 'flows.stepRetry',
    requires: ['accounts'],
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowRunStepParams,
    handler: async (params, { runtime }) => ({
      run: await (await flowServices(runtime)).runner.retry(params.runId, params.stepId)
    })
  }),
  defineMethod({
    name: 'flows.stepContinue',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowRunStepParams,
    handler: async (params, { runtime }) => ({
      run: await (await flowServices(runtime)).runner.continueStep(params.runId, params.stepId)
    })
  }),
  defineMethod({
    name: 'flows.draft',
    requires: ['accounts'],
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowDraftStartParams,
    handler: async (params, { runtime }) => ({
      draftId: (await flowServices(runtime)).drafts.start(params)
    })
  }),
  defineMethod({
    name: 'flows.draftShow',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: FlowDraftIdParams,
    handler: async (params, { runtime }) => ({
      draft: await (await flowServices(runtime)).drafts.view(params.draftId)
    })
  })
]
