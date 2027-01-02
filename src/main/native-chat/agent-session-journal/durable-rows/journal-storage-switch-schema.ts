import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

/** The stored row of what the first turn after an in-chat harness switch carried. */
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
