import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { SCHEDULED_SEND_MAX_AHEAD_MS } from '../../../../../shared/agent-session/requests/agent-session-scheduled-send'

export type NativeChatSendLaterChoice = { id: 'hour' | 'evening' | 'tomorrow'; at: number }

const EVENING_HOUR = 18
const MORNING_HOUR = 9
// Intl formatter caches key on option identity, so these stay module constants.
const WHEN_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short'
}
const CLOCK_FORMAT: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }

/** In 1 hour; this evening while it is still well before; tomorrow morning. Local time throughout. */
export function nativeChatSendLaterChoices(now: Date): NativeChatSendLaterChoice[] {
  const hour = new Date(now.getTime() + 60 * 60_000)
  hour.setSeconds(0, 0)
  const evening = new Date(now)
  evening.setHours(EVENING_HOUR, 0, 0, 0)
  const tomorrow = new Date(now)
  tomorrow.setDate(now.getDate() + 1)
  tomorrow.setHours(MORNING_HOUR, 0, 0, 0)
  return [
    { id: 'hour', at: hour.getTime() },
    ...(evening.getTime() - now.getTime() >= 60 * 60_000
      ? [{ id: 'evening' as const, at: evening.getTime() }]
      : []),
    { id: 'tomorrow', at: tomorrow.getTime() }
  ]
}

/** Weekday, date, time and zone, so the reader never has to guess which day or clock. */
export function formatNativeChatSendLaterTime(at: number): string {
  return uiDateTimeFormat(WHEN_FORMAT).format(at)
}

export function formatNativeChatSendLaterClock(at: number): string {
  return uiDateTimeFormat(CLOCK_FORMAT).format(at)
}

export function nativeChatSendLaterTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** The value a `datetime-local` input takes, in local time. */
export function nativeChatSendLaterInputValue(at: number): string {
  const date = new Date(at)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

/** A `datetime-local` value read as local time; null when empty or unreadable. */
export function readNativeChatSendLaterInput(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) {
    return null
  }
  const [, year, month, day, hours, minutes] = match.map(Number)
  const at = new Date(year!, month! - 1, day!, hours!, minutes!).getTime()
  return Number.isFinite(at) ? at : null
}

export function nativeChatSendLaterInputBounds(now: number): { min: string; max: string } {
  return {
    min: nativeChatSendLaterInputValue(now + 60_000),
    max: nativeChatSendLaterInputValue(now + SCHEDULED_SEND_MAX_AHEAD_MS)
  }
}
