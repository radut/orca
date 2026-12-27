import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** A terminal agent stopped on a usage limit no other account could take, and when Orca resumes it. */
export const TerminalLimitResume = lazyZodSchema(() =>
  z.object({
    paneKey: z.string().min(1),
    provider: z.string().min(1),
    /** The agent's name, as the stop's notices word it. */
    agentLabel: z.string().optional(),
    /** The stopped turn's hook-row `stateStartedAt`: any later turn supersedes the resume. */
    stoppedAt: z.number().finite(),
    resumeAt: z.number().finite(),
    /** The account it resumes on; null is the provider's own default login. */
    accountId: z.string().nullable(),
    /** That account's name as the user sees it; absent when it has none. */
    accountLabel: z.string().optional(),
    /** The pane's own account: resuming elsewhere first switches accounts. */
    onOwnAccount: z.boolean(),
    cancelled: z.boolean().optional()
  })
)
export type TerminalLimitResume = z.infer<typeof TerminalLimitResume>

export const TerminalLimitResumePaneParams = lazyZodSchema(() =>
  z.object({ paneKey: z.string().min(1) }).strict()
)

export const TerminalLimitResumesParams = lazyZodSchema(() => z.object({}).optional().default({}))
