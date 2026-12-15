import { uiDateTimeFormat } from './ui-intl-locale'

const EVENT_CLOCK: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }
const EVENT_WEEKDAY_CLOCK: Intl.DateTimeFormatOptions = { weekday: 'short', ...EVENT_CLOCK }
const EVENT_DAY: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
const EVENT_DAY_YEAR: Intl.DateTimeFormatOptions = { ...EVENT_DAY, year: 'numeric' }

const DAY_MS = 24 * 60 * 60 * 1000

function startOfDay(at: number): number {
  const day = new Date(at)
  day.setHours(0, 0, 0, 0)
  return day.getTime()
}

/** When something happened, as a list or detail row shows it: "9:14 AM" today, "Fri 9:14 AM" this week, else "Nov 24". */
export function formatEventTime(at: number, intlLocale: string, now: number = Date.now()): string {
  // Intl throws on a time past the Date range, which a malformed commit can carry.
  if (!Number.isFinite(new Date(at).getTime())) {
    return ''
  }
  // Rounded so a daylight-saving day still counts as one.
  const daysAgo = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS)
  if (daysAgo === 0) {
    return uiDateTimeFormat(EVENT_CLOCK, intlLocale).format(at)
  }
  if (daysAgo > 0 && daysAgo < 7) {
    return uiDateTimeFormat(EVENT_WEEKDAY_CLOCK, intlLocale).format(at)
  }
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear()
  return uiDateTimeFormat(sameYear ? EVENT_DAY : EVENT_DAY_YEAR, intlLocale).format(at)
}
