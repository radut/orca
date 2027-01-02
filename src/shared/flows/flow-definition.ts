import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const FLOW_MAX_STEPS = 12
/** Steps of one run working at once; the rest wait their turn. */
export const FLOW_MAX_CONCURRENT_STEPS = 3
export const FLOW_STEP_INSTRUCTIONS_MAX = 8_000
export const FLOW_START_TEXT_MAX = 8_000

const StepId = lazyZodSchema(() =>
  z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'Step ids are short lowercase words joined by dashes.')
)

export const FlowStepSchema = lazyZodSchema(() =>
  z.object({
    id: StepId,
    name: z.string().trim().min(1).max(80),
    kind: z.enum(['agent', 'wait']),
    /** Agent id as Orca names it (`claude`, `codex`, …); agent steps only. */
    agent: z.string().trim().min(1).max(64).optional(),
    instructions: z.string().max(FLOW_STEP_INSTRUCTIONS_MAX).optional(),
    /** Earlier steps this one runs after and whose final reports it receives. */
    after: z.array(StepId).max(FLOW_MAX_STEPS)
  })
)
export type FlowStep = z.infer<typeof FlowStepSchema>

export const FlowStepsSchema = lazyZodSchema(() =>
  z
    .array(FlowStepSchema)
    .min(1)
    .max(FLOW_MAX_STEPS)
    .superRefine((steps, ctx) => {
      const seen = new Set<string>()
      const names = new Set<string>()
      steps.forEach((step, index) => {
        const fail = (message: string): void =>
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index], message })
        if (seen.has(step.id)) {
          fail(`Step id "${step.id}" is used twice.`)
        }
        if (names.has(step.name.toLowerCase())) {
          fail(`Step name "${step.name}" is used twice.`)
        }
        for (const dep of step.after) {
          if (!seen.has(dep)) {
            fail(`"${step.name}" can only run after earlier steps.`)
          }
        }
        if (new Set(step.after).size !== step.after.length) {
          fail(`"${step.name}" lists the same earlier step twice.`)
        }
        if (step.kind === 'agent' && (!step.agent || !step.instructions?.trim())) {
          fail(`"${step.name}" needs an agent and instructions.`)
        }
        seen.add(step.id)
        names.add(step.name.toLowerCase())
      })
    })
)

export const FlowInputSchema = lazyZodSchema(() =>
  z.object({
    name: z.string().trim().min(1).max(80),
    /** The worktree or folder workspace every step runs in. */
    workspaceId: z.string().min(1).max(512),
    steps: FlowStepsSchema
  })
)
export type FlowInput = z.infer<typeof FlowInputSchema>

export type Flow = FlowInput & {
  id: string
  createdAt: number
  updatedAt: number
}

/** The first validation message, for a one-line error. */
export function flowValidationMessage(error: z.ZodError): string {
  const issue = error.issues[0]
  return issue ? issue.message : 'The flow is not valid.'
}

/** Short stable ids for steps a person or an agent named. */
export function flowStepIdFrom(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'step'
  let id = base
  for (let n = 2; taken.has(id); n += 1) {
    id = `${base}-${n}`
  }
  return id
}
