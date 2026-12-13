import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const AgentJournalHarnessSwitchSchema = lazyZodSchema(() =>
  z.object({
    fromAgent: z.string().min(1),
    toAgent: z.string().min(1),
    toModel: z.string().min(1).optional()
  })
)

/** The cleared-context mark a `/clear` row carries. */
export const AgentJournalContextClearSchema = lazyZodSchema(() =>
  z.object({
    operationId: z.string().min(1).max(512),
    afterFence: z.number().int().nonnegative(),
    clearedAt: z.number().int().nonnegative()
  })
)

/** What a context-handoff row says was carried to the new harness. */
export const AgentJournalContextHandoffSchema = lazyZodSchema(() =>
  z.object({
    fromAgent: z.string().min(1),
    toAgent: z.string().min(1),
    turns: z.number().int().nonnegative(),
    omittedTurns: z.number().int().nonnegative(),
    tokens: z.number().int().nonnegative(),
    fullRecord: z.literal(true).optional(),
    text: z.string()
  })
)

/** The context sizes a compaction row reports, when its provider reported them. */
export const AgentJournalCompactionTokensSchema = lazyZodSchema(() =>
  z.object({
    tokensBefore: z.number().int().positive().optional(),
    tokensAfter: z.number().int().positive().optional(),
    idle: z.literal(true).optional()
  })
)
