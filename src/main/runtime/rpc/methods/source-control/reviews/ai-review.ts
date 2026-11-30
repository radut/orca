// Review with AI: reviewers run on the host that owns the worktree; findings land as tagged diff notes.
import {
  AiReviewAutoReviewGetParams,
  AiReviewAutoReviewSetParams,
  AiReviewCancelParams,
  AiReviewFindingsParams,
  AiReviewReviewersParams,
  AiReviewRunParams,
  AiReviewStatusParams
} from '../../../../../../shared/rpc-contract/source-control/ai-review-params'
import type { AiReviewRunStatus } from '../../../../../../shared/ai-review/ai-review-types'
import { defineMethod, defineStreamingMethod } from '../../../core'
import { bindStructuredAgentSessionStream } from '../../structured-sessions/subscriptions/structured-agent-session-status-stream'
import type { AiReviewHost } from '../../../../../ai-review/ai-review-host'
import { getRuntimeDesktopSurface } from '../../../../construction/runtime-desktop-surface'
import type { OrcaRuntimeService } from '../../../../orca-runtime'

function aiReviewHost(runtime: OrcaRuntimeService): AiReviewHost {
  return {
    resolveTarget: (selector) => runtime.resolveAiReviewTarget(selector),
    readNotes: (worktreeId) => runtime.requireStore().getWorktreeMeta(worktreeId)?.diffComments,
    writeNotes: (selector, next, base) =>
      runtime.updateManagedWorktreeMeta(selector, { diffComments: next, diffCommentsBase: base }),
    notify: (title, body) => {
      getRuntimeDesktopSurface().showNotification({ title, body })
    }
  }
}

type AiReviewStatusResult = { run: AiReviewRunStatus | null; interrupted?: true }

export const AI_REVIEW_METHODS = [
  defineMethod({
    name: 'review.reviewers',
    permission: 'workspace',
    params: AiReviewReviewersParams,
    handler: async (params, { runtime }) => {
      const target = await runtime.resolveAiReviewTarget(params.worktree)
      const { listAiReviewReviewers, readHostCustomReviewers } =
        await import('../../../../../ai-review/ai-review-reviewers')
      return {
        reviewers: await listAiReviewReviewers({
          wslDistro: target.gitOptions.wslDistro,
          agentCmdOverrides: target.agentCmdOverrides,
          customReviewers: readHostCustomReviewers(target.hostSettings?.customReviewers)
        })
      }
    }
  }),
  defineMethod({
    name: 'review.run',
    permission: 'workspace',
    params: AiReviewRunParams,
    handler: async (params, { runtime }) => {
      const { startAiReview } = await import('../../../../../ai-review/ai-review-start')
      return startAiReview(aiReviewHost(runtime), {
        worktree: params.worktree,
        range: params.range,
        reviewers: params.reviewers,
        ...(params.promptTemplate !== undefined ? { promptTemplate: params.promptTemplate } : {}),
        ...(params.origin ? { origin: params.origin } : {}),
        ...(params.supersede ? { supersede: true } : {}),
        ...(params.skipIfSameDiff ? { skipIfSameDiff: true } : {})
      })
    }
  }),
  defineMethod({
    name: 'review.status',
    permission: 'workspace',
    params: AiReviewStatusParams,
    handler: async (params, { runtime }): Promise<AiReviewStatusResult> => {
      const target = await runtime.resolveAiReviewTarget(params.worktree)
      const { getLatestAiReviewRun } =
        await import('../../../../../ai-review/ai-review-run-registry')
      const run = getLatestAiReviewRun(target.worktreeId) ?? null
      if (params.runId && run?.runId !== params.runId) {
        return { run, interrupted: true }
      }
      return { run }
    }
  }),
  defineMethod({
    name: 'review.findings',
    permission: 'workspace',
    params: AiReviewFindingsParams,
    handler: async (params, { runtime }) => {
      const target = await runtime.resolveAiReviewTarget(params.worktree)
      const notes = runtime.requireStore().getWorktreeMeta(target.worktreeId)?.diffComments ?? []
      const findings = notes.filter((note) => {
        const tag = note.aiReview
        return (
          tag !== undefined &&
          (params.includeSent === true || note.sentAt === undefined) &&
          (!params.runId || tag.runId === params.runId) &&
          (!params.origin || tag.origin === params.origin) &&
          (!params.reviewerId ||
            tag.reviewerId === params.reviewerId ||
            (tag.also ?? []).some((entry) => entry.reviewerId === params.reviewerId))
        )
      })
      return { worktreeId: target.worktreeId, findings }
    }
  }),
  // Per-workspace opt-in for review after agent turns, kept in this host's settings; a trigger reads it.
  defineMethod({
    name: 'review.autoReview.get',
    permission: 'workspace',
    params: AiReviewAutoReviewGetParams,
    handler: async (params, { runtime }) => {
      const target = await runtime.resolveAiReviewTarget(params.worktree)
      const entry = target.hostSettings?.autoReview?.[target.worktreeId]
      return {
        worktreeId: target.worktreeId,
        enabled: entry !== undefined,
        reviewers: entry?.reviewers ?? []
      }
    }
  }),
  defineMethod({
    name: 'review.autoReview.set',
    permission: 'workspace',
    params: AiReviewAutoReviewSetParams,
    handler: async (params, { runtime }) => {
      const target = await runtime.resolveAiReviewTarget(params.worktree)
      const store = runtime.requireStore()
      const saved = store.getSettings().aiReview ?? {}
      const { [target.worktreeId]: previous, ...others } = saved.autoReview ?? {}
      const reviewers = params.reviewers ?? previous?.reviewers ?? ['claude']
      const autoReview = params.enabled ? { ...others, [target.worktreeId]: { reviewers } } : others
      if (!store.updateSettings) {
        throw new Error('This host cannot save settings.')
      }
      store.updateSettings({ aiReview: { ...saved, autoReview } })
      return {
        worktreeId: target.worktreeId,
        enabled: params.enabled,
        reviewers: params.enabled ? reviewers : []
      }
    }
  }),
  defineMethod({
    name: 'review.cancel',
    permission: 'workspace',
    params: AiReviewCancelParams,
    handler: async (params) => {
      const { cancelAiReviewRun } = await import('../../../../../ai-review/ai-review-run-registry')
      return { canceled: cancelAiReviewRun(params.runId) }
    }
  }),
  // Emits every status change of runs in one worktree; the first frame is the latest run, if any.
  defineStreamingMethod({
    name: 'review.subscribe',
    permission: 'workspace',
    params: AiReviewStatusParams,
    handler: async (params, ctx, emit) => {
      const target = await ctx.runtime.resolveAiReviewTarget(params.worktree)
      const registry = await import('../../../../../ai-review/ai-review-run-registry')
      let dispose = (): void => {}
      const frame = ctx.requestId ? `:${ctx.requestId}` : ''
      const stream = bindStructuredAgentSessionStream(
        ctx,
        `review:${target.worktreeId}:${ctx.connectionId ?? 'local'}${frame}`,
        () => dispose()
      )
      if (stream.isClosed()) {
        return
      }
      dispose = registry.subscribeAiReviewRuns(target.worktreeId, (run) => {
        if (!stream.isClosed()) {
          emit({ run })
        }
      })
      emit({ run: registry.getLatestAiReviewRun(target.worktreeId) ?? null })
    }
  })
] as const
