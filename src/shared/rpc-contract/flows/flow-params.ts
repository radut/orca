import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { FLOW_START_TEXT_MAX, FlowInputSchema } from '../../flows/flow-definition'

const Id = lazyZodSchema(() => z.string().min(1).max(200))

export const FlowIdParams = lazyZodSchema(() => z.object({ id: Id }))
export const FlowSaveParams = lazyZodSchema(() =>
  z.object({ id: Id.optional(), flow: FlowInputSchema })
)
export const FlowRunStartParams = lazyZodSchema(() =>
  z.object({
    id: Id,
    startText: z.string().max(FLOW_START_TEXT_MAX).optional()
  })
)
export const FlowRunIdParams = lazyZodSchema(() => z.object({ runId: Id }))
export const FlowRunStepParams = lazyZodSchema(() =>
  z.object({ runId: Id, stepId: z.string().min(1).max(40) })
)
export const FlowDraftStartParams = lazyZodSchema(() =>
  z.object({
    workspaceId: z.string().min(1).max(512),
    agent: z.string().trim().min(1).max(64),
    agents: z.array(z.string().trim().min(1).max(64)).max(64),
    description: z.string().trim().min(1).max(4_000)
  })
)
export const FlowDraftIdParams = lazyZodSchema(() => z.object({ draftId: Id }))

/** Methods a host must answer for the desktop to offer flows there. */
export const FLOWS_LIST_METHOD = 'flows.list'
