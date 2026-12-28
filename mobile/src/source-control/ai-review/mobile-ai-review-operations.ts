import * as z from 'zod'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import type { AiReviewRunStatus } from '../../../../src/shared/ai-review/ai-review-types'

const ReviewerSchema = z.object({
  id: z.string(),
  label: z.string(),
  available: z.boolean(),
  unavailableReason: z.string().optional()
})

const ReviewerStatusSchema = z.object({
  reviewerId: z.string(),
  label: z.string(),
  // A state a newer host adds reads as finished rather than dropping the frame.
  state: z.enum(['queued', 'running', 'done', 'failed', 'canceled']).catch('done'),
  error: z.string().optional(),
  findingCount: z.number().optional(),
  generalNote: z.boolean().optional()
})

/** The host's run status; unknown extra fields pass through untouched. */
export const MobileAiReviewRunSchema = z
  .looseObject({
    runId: z.string(),
    worktreeId: z.string(),
    range: z.looseObject({ kind: z.string() }),
    state: z.enum(['running', 'done', 'interrupted']).catch('done'),
    startedAt: z.number(),
    reviewers: z.array(ReviewerStatusSchema)
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the checked fields are the ones the phone reads; the rest is the host's AiReviewRunStatus as sent.
  .transform((run) => run as unknown as AiReviewRunStatus)

const AutoReviewSchema = z.object({ enabled: z.boolean(), reviewers: z.array(z.string()) })

export const aiReviewReviewersRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'review.reviewers',
    method: 'review.reviewers',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('ai-reviewers', z.object({ reviewers: z.array(ReviewerSchema) }))
  })
)

export const aiReviewStartRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'review.run',
    method: 'review.run',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('ai-review-started', z.object({ run: MobileAiReviewRunSchema }))
  })
)

export const aiReviewCancelRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'review.cancel',
    method: 'review.cancel',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('ai-review-canceled', z.object({ canceled: z.boolean() }))
  })
)

export const aiAutoReviewReadRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'review.auto-review-get',
    method: 'review.autoReview.get',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('ai-auto-review', AutoReviewSchema)
  })
)

export const aiAutoReviewWriteRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'review.auto-review-set',
    method: 'review.autoReview.set',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('ai-auto-review-written', AutoReviewSchema)
  })
)

export const aiReviewFindingsRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'review.findings',
    method: 'review.findings',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('ai-review-findings', z.object({ findings: z.array(z.unknown()) }))
  })
)
