// A run's session timer as a reader takes it from a host; a host's unknown shape reads as none.
import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const AutomationRunSessionStateSchema = lazyZodSchema(() =>
  z
    .object({
      phase: z.enum(['working', 'idle', 'waiting', 'interactive', 'closed']),
      since: z.number(),
      closedReason: z.enum(['idle', 'waiting', 'next_run']).optional(),
      limitMs: z.number().nullable().optional()
    })
    .optional()
    .catch(undefined)
)
