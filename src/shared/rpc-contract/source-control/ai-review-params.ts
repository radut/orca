import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { AiReviewCustomReviewerSchema, AiReviewRangeSchema } from '../../ai-review/ai-review-schema'
import { WorktreeSelector } from './git-core-params'

const REVIEWER_ID = z.string().min(1).max(80)

export const AiReviewReviewersParams = lazyZodSchema(() =>
  WorktreeSelector.extend({
    customReviewers: z.array(AiReviewCustomReviewerSchema).max(16).optional()
  })
)

export const AiReviewRunParams = lazyZodSchema(() =>
  WorktreeSelector.extend({
    range: AiReviewRangeSchema,
    reviewers: z.array(REVIEWER_ID).min(1).max(8),
    promptTemplate: z.string().max(20_000).optional(),
    customReviewers: z.array(AiReviewCustomReviewerSchema).max(16).optional()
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
