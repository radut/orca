// The review bot's optional limits. Every one is off by default; the loop guard is not a setting.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

const Clock = () => z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const ReviewBotSettingsSchema = lazyZodSchema(() =>
  z.object({
    /** Fix rounds per workspace before the owner is asked; null = no cap. */
    autoFixRounds: z.number().int().min(1).max(20).nullable().catch(null),
    /** Reviews per day across opted-in workspaces; over it, unattended reviews wait for the next day. */
    dailyReviews: z.number().int().min(1).max(10_000).nullable().catch(null),
    /** Unattended reviews pause between `from` and `to` (coordinator's local time); manual ones run. */
    quietHours: z.object({ from: Clock(), to: Clock() }).nullable().catch(null),
    /** The bot (made from the review template) that triages and summarises; none = notices only. */
    botName: z.string().min(1).max(80).nullable().catch(null)
  })
)
export type ReviewBotSettings = z.infer<typeof ReviewBotSettingsSchema>

export const DEFAULT_REVIEW_BOT_SETTINGS: ReviewBotSettings = {
  autoFixRounds: null,
  dailyReviews: null,
  quietHours: null,
  botName: null
}

export function parseReviewBotSettings(text: string | null): ReviewBotSettings {
  if (!text) {
    return DEFAULT_REVIEW_BOT_SETTINGS
  }
  try {
    const parsed = ReviewBotSettingsSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : DEFAULT_REVIEW_BOT_SETTINGS
  } catch {
    return DEFAULT_REVIEW_BOT_SETTINGS
  }
}

function minutesOf(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number)
  return hours * 60 + minutes
}

/** Whether `now` falls in the quiet window; a window past midnight (22:00-07:00) wraps. */
export function inQuietHours(quiet: ReviewBotSettings['quietHours'], now: Date): boolean {
  if (!quiet) {
    return false
  }
  const at = now.getHours() * 60 + now.getMinutes()
  const from = minutesOf(quiet.from)
  const to = minutesOf(quiet.to)
  if (from === to) {
    return false
  }
  return from < to ? at >= from && at < to : at >= from || at < to
}

/** The day a daily count belongs to, in the coordinator's local time. */
export function localDay(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
