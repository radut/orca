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
import { cancelLocalGeneration } from '../text-generation/execution/source-control-generation-lanes'
import { collectAiReviewDiff, type AiReviewDiff } from './ai-review-diff'
import { readHostCustomReviewers, resolveAiReviewer } from './ai-review-reviewers'
import {
  finishAiReviewRun,
  isAiReviewRunActive,
  startAiReviewRun,
  updateAiReviewer
} from './ai-review-run-registry'
import type { AiReviewHost, AiReviewTarget } from './ai-review-host'
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'

const REVIEW_TIMEOUT_MS = 10 * 60_000

export type AiReviewRunRequest = {
  worktree: string
  range: AiReviewRange
  reviewers: string[]
  promptTemplate?: string
  origin?: string
}

type RunContext = {
  host: AiReviewHost
  target: AiReviewTarget
  runId: string
  range: AiReviewRange
  customReviewers: AiReviewCustomReviewer[]
  origin?: string
  isCanceled: () => boolean
  laneId: (reviewerId: string) => string
}

// Writes for one worktree land in order, each on top of the list the previous one left.
const writeQueues = new Map<string, Promise<void>>()

function enqueueNoteWrite(worktreeId: string, write: () => Promise<void>): Promise<void> {
  const next = (writeQueues.get(worktreeId) ?? Promise.resolve()).then(write, write)
  writeQueues.set(worktreeId, next)
  void next.finally(() => {
    if (writeQueues.get(worktreeId) === next) {
      writeQueues.delete(worktreeId)
    }
  })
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
  ctx: RunContext,
  reviewerId: string,
  label: string,
  findings: AiReviewFinding[],
  scope: AiReviewDiff['scope']
): Promise<void> {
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
  await enqueueNoteWrite(ctx.target.worktreeId, async () => {
    const base: DiffComment[] = ctx.host.readNotes(ctx.target.worktreeId) ?? []
    const next = applyReviewerFindings(base, reviewerId, notes, scope)
    await ctx.host.writeNotes(ctx.target.selector, next, base)
  })
}

async function runReviewer(
  ctx: RunContext,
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
  const result = await runGenerationRequest({
    params: resolved.params,
    prompt,
    target: {
      kind: 'local',
      cwd: ctx.target.cwd,
      laneId: ctx.laneId(reviewerId),
      ...(ctx.target.gitOptions.wslDistro ? { wslDistro: ctx.target.gitOptions.wslDistro } : {}),
      ...(env.env ? { env: env.env } : {})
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
  try {
    await writeReviewerFindings(ctx, reviewerId, resolved.label, findings, diff.scope)
  } catch (error) {
    fail(`Findings could not be saved: ${error instanceof Error ? error.message : String(error)}`)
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
  const translate = getRuntimeDesktopSurface().translateNotification
  const t = (key: string, fallback: string, values?: Record<string, unknown>): string =>
    translate
      ? translate(`aiReview.notification.${key}`, fallback, values)
      : fallback.replace(/\{\{(\w+)\}\}/g, (_m, name: string) => String(values?.[name] ?? ''))
  const count = status.reviewers.reduce((sum, reviewer) => sum + (reviewer.findingCount ?? 0), 0)
  const failed = status.reviewers.filter((reviewer) => reviewer.state === 'failed').length
  return {
    title: t('title', 'AI review finished'),
    body: failed
      ? t('bodyWithFailures', '{{count}} findings, {{failed}} reviewers failed', { count, failed })
      : t('body', '{{count}} findings', { count })
  }
}

/** Starts the reviewers in parallel and returns at once; status follows through the run registry. */
export async function startAiReview(
  host: AiReviewHost,
  request: AiReviewRunRequest
): Promise<AiReviewRunStatus> {
  const target = await host.resolveTarget(request.worktree)
  if (isAiReviewRunActive(target.worktreeId)) {
    throw new Error('A review is already running in this workspace.')
  }
  // Custom command reviewers come only from the host's own settings, never from a caller.
  const customReviewers = readHostCustomReviewers(target.hostSettings?.customReviewers)
  const reviewerIds = [...new Set(request.reviewers)]
  if (reviewerIds.length === 0) {
    throw new Error('Pick at least one reviewer.')
  }
  const runId = randomUUID()
  let canceled = false
  const laneId = (reviewerId: string): string => `${runId}:${reviewerId}`
  const status: AiReviewRunStatus = {
    runId,
    worktreeId: target.worktreeId,
    range: request.range,
    state: 'running',
    ...(request.origin ? { origin: request.origin } : {}),
    startedAt: Date.now(),
    reviewers: reviewerIds.map((reviewerId) => ({
      reviewerId,
      label: resolveAiReviewer(reviewerId, request.range, {
        agentCmdOverrides: target.agentCmdOverrides,
        customReviewers
      }).label,
      state: 'queued'
    }))
  }
  startAiReviewRun(status, () => {
    canceled = true
    for (const reviewerId of reviewerIds) {
      cancelLocalGeneration('code-review', target.cwd, laneId(reviewerId))
    }
  })
  const ctx: RunContext = {
    host,
    target,
    runId,
    range: request.range,
    customReviewers,
    ...(request.origin ? { origin: request.origin } : {}),
    isCanceled: () => canceled,
    laneId
  }
  void executeRun(ctx, reviewerIds, request.promptTemplate ?? target.hostSettings?.promptTemplate)
  return status
}

async function executeRun(
  ctx: RunContext,
  reviewerIds: string[],
  promptTemplate: string | undefined
): Promise<void> {
  const { worktreeId } = ctx.target
  try {
    const diff = await collectAiReviewDiff(ctx.target.cwd, ctx.range, ctx.target.gitOptions)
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
