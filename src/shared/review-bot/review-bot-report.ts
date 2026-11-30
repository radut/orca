// What a worker host reports home after it reviewed a turn: the coordinator's review bot reads it from mail.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { AI_REVIEW_SEVERITIES } from '../ai-review/ai-review-types'

export const REVIEW_BOT_ORIGIN = 'bot:review'
/** The sender of the mail a host's review files (to the worker and home). */
export const REVIEW_BOT_SENDER = 'review-bot'
export const REVIEW_FINDINGS_REPORT_KIND = 'review_findings'
export const REVIEW_FINDINGS_REPORT_VERSION = 1
/** Findings carried per report; the rest stay as diff notes on the host. */
export const MAX_REPORTED_FINDINGS = 40
export const MAX_REPORTED_BODY = 600

export const REVIEW_TRIGGERS = ['turn', 'mid_turn', 'push', 'worker_done', 'pr', 'manual'] as const
export type ReviewTrigger = (typeof REVIEW_TRIGGERS)[number]

const Sha = () => z.string().regex(/^[0-9a-f]{7,64}$/)

export const ReportedFindingSchema = lazyZodSchema(() =>
  z.object({
    noteId: z.string().min(1).max(128),
    filePath: z.string().min(1).max(4096),
    startLine: z.number().int().min(0).optional(),
    lineNumber: z.number().int().min(0),
    severity: z.enum(AI_REVIEW_SEVERITIES),
    title: z.string().max(512),
    body: z.string().max(MAX_REPORTED_BODY),
    reviewerId: z.string().min(1).max(80),
    fingerprint: z.string().regex(/^[0-9a-f]{16,64}$/),
    /** Went to the working agent: its lines still existed when the review finished. */
    sent: z.boolean()
  })
)
export type ReportedFinding = z.infer<typeof ReportedFindingSchema>

export const ReviewFindingsReportSchema = lazyZodSchema(() =>
  z.object({
    kind: z.literal(REVIEW_FINDINGS_REPORT_KIND),
    v: z.literal(REVIEW_FINDINGS_REPORT_VERSION),
    dispatchId: z.string().min(1).max(128).nullable(),
    worktreeId: z.string().min(1).max(4096),
    trigger: z.enum(REVIEW_TRIGGERS),
    head: Sha(),
    /** The reviewed snapshot commit; equals head when the turn left nothing uncommitted. */
    commit: Sha(),
    /** The diff hash: the reviewed tree. */
    tree: Sha(),
    base: z.string().max(512).nullable(),
    runId: z.string().min(1).max(80),
    state: z.enum(['done', 'interrupted', 'failed', 'skipped']),
    error: z.string().max(1000).optional(),
    findingCount: z.number().int().min(0),
    findings: z.array(ReportedFindingSchema).max(MAX_REPORTED_FINDINGS),
    /** Findings that went to the working agent (lines still present at its rest). */
    delivered: z.number().int().min(0)
  })
)
export type ReviewFindingsReport = z.infer<typeof ReviewFindingsReportSchema>

/** Reads a mail payload as a findings report, or null when it is anything else. */
export function parseReviewFindingsReport(
  payload: string | null | undefined
): ReviewFindingsReport | null {
  if (!payload || !payload.includes(REVIEW_FINDINGS_REPORT_KIND)) {
    return null
  }
  try {
    const parsed = ReviewFindingsReportSchema.safeParse(JSON.parse(payload))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
