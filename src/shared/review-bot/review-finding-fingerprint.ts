// A finding's identity across reviewers and rounds: the file, what it says, and the lines it flags.
import { createHash } from 'node:crypto'

/** Lowercased words only: reviewers word the same finding with different case, punctuation and line numbers. */
export function normalizeFindingTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[0-9]+/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

/** The flagged lines without indentation or blank lines, so a re-indent alone keeps the fingerprint. */
export function normalizeFlaggedLines(lines: readonly string[]): string {
  return lines
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('\n')
}

export type FingerprintInput = {
  filePath: string
  title: string
  /** The flagged lines' text in the reviewed snapshot; empty for a whole-file finding. */
  flaggedLines: readonly string[]
}

export function findingFingerprint(input: FingerprintInput): string {
  return createHash('sha256')
    .update(input.filePath)
    .update('\0')
    .update(normalizeFindingTitle(input.title))
    .update('\0')
    .update(normalizeFlaggedLines(input.flaggedLines))
    .digest('hex')
    .slice(0, 32)
}

/** Lines `start..end` (1-based, inclusive) of a file's text; a whole-file finding (line 0) flags none. */
export function flaggedLinesOf(
  text: string,
  startLine: number | undefined,
  lineNumber: number
): string[] {
  if (lineNumber <= 0) {
    return []
  }
  const from = Math.max(1, Math.min(startLine ?? lineNumber, lineNumber))
  return text.split('\n').slice(from - 1, lineNumber)
}
