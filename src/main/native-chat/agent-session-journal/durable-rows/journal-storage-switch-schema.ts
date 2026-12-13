import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

/** Stored rows of an in-chat harness switch: its divider and what the first turn after it carried. */
export const storedHarnessSwitch = lazyZodSchema(() =>
  z.object({
    fromAgent: z.string(),
    toAgent: z.string(),
    toModel: z.string().optional()
  })
)

export const storedContextHandoff = lazyZodSchema(() =>
  z.object({
    fromAgent: z.string(),
    toAgent: z.string(),
    turns: z.number(),
    omittedTurns: z.number(),
    tokens: z.number(),
    fullRecord: z.literal(true).optional(),
    text: z.string()
  })
)
