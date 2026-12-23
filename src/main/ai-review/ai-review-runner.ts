import { randomUUID } from 'node:crypto'
import type { DiffComment } from '../../shared/file-review/diff-comment-types'
import { parseAiReviewOutput } from '../../shared/ai-review/ai-review-findings-parser'
import { applyReviewerFindings, findingToNote } from '../../shared/ai-review/ai-review-note-merge'
import { renderAiReviewPrompt } from '../../shared/ai-review/ai-review-prompt'
import type {
  AiReviewCustomReviewer,
  AiReviewFinding,
  AiReviewRange,
  AiReviewRunStatus
} from '../../shared/ai-review/ai-review-types'
import { runGenerationRequest } from '../text-generation/agent-generation-request'
import { prepareLocalCommitMessageAgentEnv } from '../text-generation/execution/commit-message-agent-environment'
import { spawnSourceControlAgent } from '../text-generation/execution/source-control-agent-launch'
import type { AiReviewDiff } from './ai-review-diff'
import { resolveAiReviewer } from './ai-review-reviewers'
import { finishAiReviewRun, updateAiReviewer } from './ai-review-run-registry'
import type { AiReviewHost, AiReviewTarget } from './ai-review-host'
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'

const REVIEW_TIMEOUT_MS = 10 * 60_000

export type AiReviewAgentEnv = (
  agentId: string
) => Promise<Record<string, string> | undefined> | Record<string, string> | undefined

export type AiReviewRunContext = {
  host: AiReviewHost
  target: AiReviewTarget
  runId: string
  range: AiReviewRange
  customReviewers: AiReviewCustomReviewer[]
  origin?: string
  agentEnv?: AiReviewAgentEnv
  isCanceled: () => boolean
  laneId: (reviewerId: string) => string
}

// Writes for one worktree land in order, each on top of the list the previous one left.
const writeQueues = new Map<string, Promise<void>>()

function enqueueNoteWrite(worktreeId: string, write: () => Promise<void>): Promise<void> {
  const next = (writeQueues.get(worktreeId) ?? Promise.resolve()).then(write, write)
  writeQueues.set(worktreeId, next)
  const release = (): void => {
    if (writeQueues.get(worktreeId) === next) {
      writeQueues.delete(worktreeId)
    }
  }
  // Both handlers, so a failed write's rejection stays with the caller and not an unhandled copy.
  void next.then(release, release)
  return next
}

function generalNoteFinding(text: string, diff: AiReviewDiff): AiReviewFinding {
  return {
    filePath: diff.files[0] ?? diff.untracked[0] ?? '',
    lineNumber: 0,
    severity: 'note',
    title: 'General review note',
    body: text
  }
}

async function writeReviewerFindings(
  ctx: AiReviewRunContext,
  reviewerId: string,
  label: string,
  findings: AiReviewFinding[],
  scope: AiReviewDiff['scope']
): Promise<number> {
  const notes = findings.map((finding) =>
    findingToNote(finding, {
      worktreeId: ctx.target.worktreeId,
      runId: ctx.runId,
      reviewerId,
      reviewerLabel: label,
      scope,
      ...(ctx.origin ? { origin: ctx.origin } : {}),
      now: Date.now(),
      makeId: randomUUID
    })
  )
  let saved = 0
  // Checked before reading the list and again right before the store write, since resolving the
  // write's target can await a scan during which the run is canceled or the checkout replaced.
  const assertStillWritable = (): void => {
    // A canceled run must not replace the reviewer's earlier findings; it reports as canceled.
    if (ctx.isCanceled()) {
      throw new Error('Review canceled.')
    }
    // A checkout made again at the same path is another workspace; this run reviewed the old one.
    // Without an id at the start there is nothing to compare: the first metadata write assigns one.
    if (
      ctx.target.instanceId !== undefined &&
      ctx.host.readInstanceId(ctx.target.worktreeId) !== ctx.target.instanceId
    ) {
      throw new Error('The workspace was replaced while the review ran.')
    }
  }
  await enqueueNoteWrite(ctx.target.worktreeId, async () => {
    assertStillWritable()
    const base: DiffComment[] = ctx.host.readNotes(ctx.target.worktreeId) ?? []
    const next = applyReviewerFindings(base, reviewerId, notes, scope)
    await ctx.host.writeNotes(ctx.target.selector, next, base, assertStillWritable)
    // A concurrent edit can drop a finding that joined another note; count what the list now holds.
    saved = savedFindingCount(
      ctx.host.readNotes(ctx.target.worktreeId) ?? [],
      ctx,
      reviewerId,
      scope
    )
  })
  return saved
}

// Joined entries carry no run of their own: an open note of this kind lists this reviewer only from this write.
function savedFindingCount(
  notes: readonly DiffComment[],
  ctx: AiReviewRunContext,
  reviewerId: string,
  scope: AiReviewDiff['scope']
): number {
  return notes.filter((note) => {
    const tag = note.aiReview
    if (!tag) {
      return false
    }
    if (tag.reviewerId === reviewerId) {
      return tag.runId === ctx.runId
    }
    return (
      note.sentAt === undefined &&
      note.updatedAt === undefined &&
      (note.scope === 'branch') === (scope === 'branch') &&
      (tag.also ?? []).some((entry) => entry.reviewerId === reviewerId)
    )
  }).length
}

async function runReviewer(
  ctx: AiReviewRunContext,
  reviewerId: string,
  prompt: string,
  diff: AiReviewDiff
): Promise<void> {
  const { worktreeId } = ctx.target
  const resolved = resolveAiReviewer(reviewerId, ctx.range, {
    agentCmdOverrides: ctx.target.agentCmdOverrides,
    customReviewers: ctx.customReviewers
  })
  const fail = (error: string): void =>
    updateAiReviewer(worktreeId, ctx.runId, reviewerId, {
      state: ctx.isCanceled() ? 'canceled' : 'failed',
      error,
      finishedAt: Date.now()
    })
  if (!resolved.ok) {
    fail(resolved.error)
    return
  }
  updateAiReviewer(worktreeId, ctx.runId, reviewerId, { state: 'running', startedAt: Date.now() })
  const env = await prepareLocalCommitMessageAgentEnv(
    resolved.params.agentId,
    ctx.target.agentEnvironment,
    ctx.target.agentRuntimeTarget
  )
  if (!env.ok) {
    fail(env.error)
    return
  }
  const extraEnv = await ctx.agentEnv?.(resolved.params.agentId)
  const launchEnv = extraEnv ? { ...(env.env ?? process.env), ...extraEnv } : env.env
  const result = await runGenerationRequest({
    params: resolved.params,
    prompt,
    target: {
      kind: 'local',
      cwd: ctx.target.cwd,
      laneId: ctx.laneId(reviewerId),
      ...(ctx.target.gitOptions.wslDistro ? { wslDistro: ctx.target.gitOptions.wslDistro } : {}),
      ...(launchEnv ? { env: launchEnv } : {})
    },
    operation: 'code-review',
    spawnAgent: spawnSourceControlAgent,
    shouldExecute: () => !ctx.isCanceled(),
    timeoutMs: REVIEW_TIMEOUT_MS
  })
  if (!result.success) {
    fail(result.error)
    return
  }
  const parsed = parseAiReviewOutput(result.rawOutput)
  const findings = parsed.generalNote
    ? [...parsed.findings, generalNoteFinding(parsed.generalNote, diff)]
    : parsed.findings
  let saved: number
  try {
    saved = await writeReviewerFindings(ctx, reviewerId, resolved.label, findings, diff.scope)
  } catch (error) {
    fail(
      ctx.isCanceled()
        ? 'Review canceled.'
        : `Findings could not be saved: ${error instanceof Error ? error.message : String(error)}`
    )
    return
  }
  // Failed, so a same-diff retry runs this reviewer again instead of reusing a run that lost findings.
  if (saved < findings.length) {
    fail(`${findings.length - saved} of ${findings.length} findings could not be saved.`)
    return
  }
  updateAiReviewer(worktreeId, ctx.runId, reviewerId, {
    state: 'done',
    findingCount: findings.length,
    ...(parsed.generalNote ? { generalNote: true } : {}),
    finishedAt: Date.now()
  })
}

function describeFinished(status: AiReviewRunStatus): { title: string; body: string } {
  const surface = getRuntimeDesktopSurface()
  const t = (key: string, fallback: string, values?: Record<string, unknown>): string =>
    surface.translateNotification
      ? surface.translateNotification(key, fallback, values)
      : fallback.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(values?.[name] ?? ''))
  const total = status.reviewers.reduce((sum, reviewer) => sum + (reviewer.findingCount ?? 0), 0)
  const failed = status.reviewers.filter((reviewer) => reviewer.state === 'failed').length
  return {
    title: t('aiReview.notification.title', 'AI review finished'),
    body: failed
      ? t(
          'aiReview.notification.bodyWithFailures',
          'Findings: {{total}}. Reviewers that failed: {{failed}}',
          { total, failed }
        )
      : t('aiReview.notification.body', 'Findings: {{total}}', { total })
  }
}

/** Runs the reviewers in parallel; status follows through the run registry. */
export async function executeAiReviewRun(
  ctx: AiReviewRunContext,
  reviewerIds: string[],
  diff: AiReviewDiff,
  promptTemplate: string | undefined
): Promise<void> {
  const { worktreeId } = ctx.target
  try {
    const prompt = renderAiReviewPrompt({ ...diff, range: ctx.range, template: promptTemplate })
    await Promise.all(
      reviewerIds.map((reviewerId) =>
        runReviewer(ctx, reviewerId, prompt, diff).catch((error: unknown) =>
          updateAiReviewer(worktreeId, ctx.runId, reviewerId, {
            state: 'failed',
            error: error instanceof Error ? error.message : String(error),
            finishedAt: Date.now()
          })
        )
      )
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    for (const reviewerId of reviewerIds) {
      updateAiReviewer(worktreeId, ctx.runId, reviewerId, {
        state: 'failed',
        error: message,
        finishedAt: Date.now()
      })
    }
  }
  const finished = finishAiReviewRun(worktreeId, ctx.runId)
  if (finished && !ctx.isCanceled()) {
    const { title, body } = describeFinished(finished)
    ctx.host.notify(title, body)
  }
}
