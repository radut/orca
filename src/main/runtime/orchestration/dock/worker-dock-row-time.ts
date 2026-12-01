import { exposeUtcTimestamp } from '../db/utc-timestamp'

/** A dock row's time column as epoch milliseconds: a number as is, a stored UTC timestamp parsed. */
export function epoch(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value !== 'string') {
    return null
  }
  const ms = Date.parse(exposeUtcTimestamp(value) ?? '')
  return Number.isFinite(ms) ? ms : null
}
