/** Max stored length; a deeper subfolder than this is not a plausible monorepo package path. */
const MAX_DEFAULT_FOLDER_LENGTH = 512

/**
 * Normalize a repo's "Default folder" to forward-slash segments relative to the worktree root.
 * Returns null for empty input and undefined for an invalid path (absolute, `~`, or `..`).
 */
export function normalizeRepoDefaultFolder(value: unknown): string | null | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }
  if (
    trimmed.length > MAX_DEFAULT_FOLDER_LENGTH ||
    trimmed.includes('\0') ||
    /^[\\/]/.test(trimmed) ||
    /^[a-zA-Z]:/.test(trimmed) ||
    trimmed.startsWith('~')
  ) {
    return undefined
  }
  const segments = trimmed.split(/[\\/]+/).filter((segment) => segment && segment !== '.')
  if (segments.some((segment) => segment === '..')) {
    return undefined
  }
  return segments.length ? segments.join('/') : null
}
