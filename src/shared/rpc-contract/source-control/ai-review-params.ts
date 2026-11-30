import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { AiReviewOriginSchema, AiReviewRangeSchema } from '../../ai-review/ai-review-schema'
import { WorktreeSelector } from './git-core-params'

const REVIEWER_ID = z.string().min(1).max(80)

export const AiReviewReviewersParams = WorktreeSelector

export const AiReviewRunParams = lazyZodSchema(() =>
  WorktreeSelector.extend({
    range: AiReviewRangeSchema,
    reviewers: z.array(REVIEWER_ID).min(1).max(8),
    promptTemplate: z.string().max(20_000).optional(),
    origin: AiReviewOriginSchema.optional()
  })
)

export const AiReviewStatusParams = lazyZodSchema(() =>
  WorktreeSelector.extend({
    /** A run the caller is following; unknown to this host (e.g. after a restart) reads as interrupted. */
    runId: z.string().min(1).max(80).optional()
  })
)

export const AiReviewCancelParams = lazyZodSchema(() =>
  WorktreeSelector.extend({ runId: z.string().min(1).max(80) })
)

export const AiReviewFindingsParams = lazyZodSchema(() =>
  WorktreeSelector.extend({
    runId: z.string().min(1).max(80).optional(),
    reviewerId: REVIEWER_ID.optional(),
    origin: AiReviewOriginSchema.optional(),
    supersede: z.boolean().optional(),
    skipIfSameDiff: z.boolean().optional(),
    /** Findings already sent to an agent are left out unless asked for. */
    includeSent: z.boolean().optional()
  })
)

export const AiReviewAutoReviewGetParams = WorktreeSelector

export const AiReviewAutoReviewSetParams = lazyZodSchema(() =>
  WorktreeSelector.extend({
    enabled: z.boolean(),
    reviewers: z.array(REVIEWER_ID).min(1).max(8).optional(),
    /** Why it is turned off (e.g. a loop guard); kept so the owner can see it. */
    reason: z.string().max(500).optional()
  })
)
