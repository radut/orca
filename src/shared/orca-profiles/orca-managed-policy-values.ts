// Value readers shared by every managed-policy key: MDM plists, registry values and JSON disagree on types.

export function readCaseInsensitiveKey(
  entries: readonly [string, unknown][],
  target: string
): { found: boolean; value: unknown } {
  const lower = target.toLowerCase()
  for (const [key, value] of entries) {
    if (key.toLowerCase() === lower) {
      return { found: true, value }
    }
  }
  return { found: false, value: undefined }
}

export function parseBooleanValue(value: unknown): boolean | null {
  if (typeof value === 'boolean') {
    return value
  }
  if (value === 1 || value === '1' || value === 'true' || value === 'TRUE') {
    return true
  }
  if (value === 0 || value === '0' || value === 'false' || value === 'FALSE') {
    return false
  }
  return null
}

export function parseIdListValue(value: unknown, pattern: RegExp): string[] | null {
  let candidates: unknown[]
  if (Array.isArray(value)) {
    candidates = value
  } else if (typeof value === 'string') {
    candidates = value
      .split(/[\s,;]+/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
  } else {
    return null
  }
  const parsed: string[] = []
  for (const entry of candidates) {
    if (typeof entry !== 'string') {
      return null
    }
    const trimmed = entry.trim()
    if (!pattern.test(trimmed)) {
      return null
    }
    if (!parsed.includes(trimmed)) {
      parsed.push(trimmed)
    }
  }
  return parsed
}

export function parseIntegerInRange(value: unknown, min: number, max: number): number | null {
  const numeric =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim().length > 0
        ? Number(value.trim())
        : Number.NaN
  return Number.isInteger(numeric) && numeric >= min && numeric <= max ? numeric : null
}
