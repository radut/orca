import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { REVIEW_TRIGGERS } from '../../review-bot/review-bot-report'

const REVIEWERS = () =>
  z
    .array(
      z
        .string()
        .min(1)
        .max(80)
        .regex(/^[A-Za-z0-9_.:-]+$/)
    )
    .min(1)
    .max(8)

/** A workspace on this coordinator by selector, or a worker's (on any host) by its Dispatch. */
export const ReviewBotWorkspaceParams = lazyZodSchema(() =>
  z
    .object({
      worktree: z.string().min(1).max(4096).optional(),
      dispatch: z.string().min(1).max(200).optional()
    })
    .refine((value) => Boolean(value.worktree) !== Boolean(value.dispatch), {
      message: 'Name the workspace with exactly one of --worktree or --dispatch.'
    })
)

/** The owner's answer; a caller that is not the person passes the one-time code the stop issued. */
export const ReviewBotResumeParams = lazyZodSchema(() =>
  z.object({
    worktree: z.string().min(1).max(4096).optional(),
    dispatch: z.string().min(1).max(200).optional(),
    code: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional()
  })
)

export const ReviewBotWatchParams = lazyZodSchema(() =>
  z.object({
    worktree: z.string().min(1).max(4096).optional(),
    dispatch: z.string().min(1).max(200).optional(),
    reviewers: REVIEWERS().optional()
  })
)

export const ReviewBotRunParams = lazyZodSchema(() =>
  z.object({
    worktree: z.string().min(1).max(4096).optional(),
    dispatch: z.string().min(1).max(200).optional(),
    reviewers: REVIEWERS().optional()
  })
)

export const ReviewBotStatusParams = lazyZodSchema(() =>
  z.object({
    worktree: z.string().min(1).max(4096).optional(),
    dispatch: z.string().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(100).optional()
  })
)

const Clock = () => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const ReviewBotSettingsParams = lazyZodSchema(() =>
  z
    .object({
      autoFixRounds: z.number().int().min(1).max(20).nullable().optional(),
      dailyReviews: z.number().int().min(1).max(10_000).nullable().optional(),
      quietHours: z.object({ from: Clock(), to: Clock() }).nullable().optional(),
      botName: z.string().min(1).max(80).nullable().optional()
    })
    .strict()
)

/** Coordinator to the host that owns a worktree: snapshot it now and review it. */
export const ReviewBotHostRunParams = lazyZodSchema(() =>
  z.object({
    worktree: z.string().min(1).max(4096),
    reviewers: REVIEWERS(),
    trigger: z.enum(REVIEW_TRIGGERS),
    base: z
      .string()
      .min(1)
      .max(512)
      .regex(/^[^\s\0-][^\s\0]*$/)
      .optional()
  })
)

/** What a host answers reviewBot.hostRun: the snapshot it is reviewing. */
export const HostReviewStartSchema = lazyZodSchema(() =>
  z.object({
    worktreeId: z.string().min(1),
    head: z.string().min(1),
    commit: z.string().min(1),
    tree: z.string().min(1)
  })
)
export type HostReviewStart = z.infer<typeof HostReviewStartSchema>
