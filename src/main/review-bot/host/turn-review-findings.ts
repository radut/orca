// A finished turn review's findings, read on the host that ran it: fingerprinted against the reviewed
// snapshot, and checked against the live files so only findings whose lines still exist reach the agent.
import { lstat, readFile } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import type { DiffComment } from '../../../shared/file-review/diff-comment-types'
import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'
import {
  findingFingerprint,
  flaggedLinesOf,
  normalizeFlaggedLines
} from '../../../shared/review-bot/review-finding-fingerprint'
import {
  MAX_REPORTED_BODY,
  MAX_REPORTED_FINDINGS,
  type ReportedFinding
} from '../../../shared/review-bot/review-bot-report'
import { AI_REVIEW_SEVERITIES } from '../../../shared/ai-review/ai-review-types'

/** `send`: goes to the working agent (its lines still exist and it passed the host's noise policy). */
export type TurnFinding = { note: DiffComment; reported: ReportedFinding; send: boolean }

const SEVERITY_RANK = new Map<string, number>(AI_REVIEW_SEVERITIES.map((s, i) => [s, i]))

/** The run's own unsent findings, most severe first. */
export function runFindings(
  notes: readonly DiffComment[] | undefined,
  runId: string
): DiffComment[] {
  return (notes ?? [])
    .filter((note) => note.aiReview?.runId === runId && note.sentAt === undefined)
    .toSorted(
      (a, b) =>
        (SEVERITY_RANK.get(a.aiReview?.severity ?? 'note') ?? 9) -
        (SEVERITY_RANK.get(b.aiReview?.severity ?? 'note') ?? 9)
    )
}

async function snapshotText(cwd: string, commit: string, path: string): Promise<string | null> {
  try {
    const { stdout } = await gitExecFileAsync(['show', `${commit}:${path}`], {
      cwd,
      maxBuffer: 16 * 1024 * 1024
    })
    return String(stdout)
  } catch {
    return null
  }
}

const MAX_LIVE_FILE_BYTES = 16 * 1024 * 1024

/** A reviewer names the path: read it only inside the worktree, only a regular file under the cap. */
async function liveText(cwd: string, path: string): Promise<string | null> {
  const root = resolve(cwd)
  const full = resolve(root, path)
  const inside = relative(root, full)
  if (isAbsolute(path) || inside === '' || inside.startsWith('..') || isAbsolute(inside)) {
    return null
  }
  try {
    const stat = await lstat(full)
    if (!stat.isFile() || stat.size > MAX_LIVE_FILE_BYTES) {
      return null
    }
    return await readFile(full, 'utf8')
  } catch {
    return null
  }
}

/** The flagged text is still in the file (anywhere: edits above it may have moved it). */
function linesStillThere(flagged: readonly string[], live: string | null): boolean {
  if (live === null) {
    return false
  }
  const wanted = normalizeFlaggedLines(flagged)
  return wanted === '' || normalizeFlaggedLines(live.split('\n')).includes(wanted)
}

export async function readTurnFindings(
  cwd: string,
  commit: string,
  notes: readonly DiffComment[]
): Promise<TurnFinding[]> {
  const texts = new Map<string, Promise<[string | null, string | null]>>()
  const textsOf = (path: string) => {
    let pending = texts.get(path)
    if (!pending) {
      pending = Promise.all([snapshotText(cwd, commit, path), liveText(cwd, path)])
      texts.set(path, pending)
    }
    return pending
  }
  return Promise.all(
    notes.map(async (note): Promise<TurnFinding> => {
      const [reviewed, live] = await textsOf(note.filePath)
      const flagged = reviewed ? flaggedLinesOf(reviewed, note.startLine, note.lineNumber) : []
      const tag = note.aiReview
      const stillThere = linesStillThere(flagged, live)
      return {
        note,
        send: stillThere,
        reported: {
          noteId: note.id,
          filePath: note.filePath,
          ...(note.startLine !== undefined ? { startLine: note.startLine } : {}),
          lineNumber: note.lineNumber,
          severity: tag?.severity ?? 'note',
          title: (tag?.title ?? '').slice(0, 512),
          body: note.body.slice(0, MAX_REPORTED_BODY),
          reviewerId: tag?.reviewerId ?? 'unknown',
          fingerprint: findingFingerprint({
            filePath: note.filePath,
            title: tag?.title ?? note.body.slice(0, 120),
            flaggedLines: flagged
          }),
          sent: stillThere
        }
      }
    })
  )
}

/** The report carries the most severe findings, at most the cap. */
export function reportedSlice(findings: readonly TurnFinding[]): ReportedFinding[] {
  return findings.slice(0, MAX_REPORTED_FINDINGS).map((finding) => finding.reported)
}
