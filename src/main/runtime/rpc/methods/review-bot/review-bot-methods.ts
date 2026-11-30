// The review bot on the coordinator (watch, manual review on the owning host, the owner's answer,
// settings, status) and the host side a coordinator calls to review one of its worktrees now.
import {
  ReviewBotHostRunParams,
  ReviewBotResumeParams,
  ReviewBotRunParams,
  ReviewBotSettingsParams,
  ReviewBotStatusParams,
  ReviewBotWatchParams,
  ReviewBotWorkspaceParams
} from '../../../../../shared/rpc-contract/review-bot/review-bot-params'
import { defineMethod } from '../../core'
import { isPersonCaller } from '../orchestration/access/worker-approval-access'
import { OrchestrationError } from '../../../orchestration/orchestration-error'
import type { OrcaRuntimeService } from '../../../orca-runtime'

const DEFAULT_REVIEWERS = ['claude', 'codex']

async function coordinator() {
  const [target, ledger, runs, service, report, actions, effects] = await Promise.all([
    import('../../../../review-bot/coordinator/review-workspace-target'),
    import('../../../orchestration/db/review-bot/review-ledger-store'),
    import('../../../orchestration/db/review-bot/review-run-store'),
    import('../../../../review-bot/coordinator/review-bot-service'),
    import('../../../../review-bot/coordinator/review-report-ledger'),
    import('../../../../review-bot/coordinator/review-report-actions'),
    import('../../../../review-bot/coordinator/review-bot-effects')
  ])
  return { ...target, ...ledger, ...runs, ...service, ...report, ...actions, ...effects }
}

async function watchedWorkspace(
  runtime: OrcaRuntimeService,
  input: { worktree?: string; dispatch?: string }
) {
  const c = await coordinator()
  const target = await c.resolveReviewWorkspace(runtime, input)
  return { c, workspace: c.ensureReviewWorkspace(runtime.getOrchestrationDb(), target) }
}

export const REVIEW_BOT_METHODS = [
  defineMethod({
    name: 'reviewBot.watch',
    permission: 'workspace',
    params: ReviewBotWatchParams,
    handler: async (params, { runtime }) => {
      const { c, workspace } = await watchedWorkspace(runtime, params)
      const db = runtime.getOrchestrationDb()
      const updated = c.updateReviewWorkspace(db, workspace.worktreeId, {
        optedIn: true,
        ...(params.reviewers ? { reviewers: params.reviewers } : {})
      })
      await c.syncHostSwitches(runtime, new Date())
      return { workspace: updated }
    }
  }),
  defineMethod({
    name: 'reviewBot.unwatch',
    permission: 'workspace',
    params: ReviewBotWorkspaceParams,
    handler: async (params, { runtime }) => {
      const { c, workspace } = await watchedWorkspace(runtime, params)
      const db = runtime.getOrchestrationDb()
      const updated = c.updateReviewWorkspace(db, workspace.worktreeId, {
        optedIn: false,
        openRound: null
      })
      await c.syncHostSwitches(runtime, new Date())
      return { workspace: updated }
    }
  }),
  defineMethod({
    name: 'reviewBot.resume',
    permission: 'workspace',
    params: ReviewBotResumeParams,
    handler: async (params, ctx) => {
      const { runtime } = ctx
      const { c, workspace } = await watchedWorkspace(runtime, params)
      const db = runtime.getOrchestrationDb()
      // The stop waits for the owner: an agent (the looping worker included) needs the code only they and the bot got.
      const code = c.readReviewMeta(db, c.resumeCodeKey(workspace.worktreeId))
      if (!isPersonCaller(ctx) && (!code || params.code !== code)) {
        throw new OrchestrationError(
          'owner_required',
          'Only the owner resumes reviews here: answer in Orca, or pass the --code from the stop notice.'
        )
      }
      c.writeReviewMeta(db, c.resumeCodeKey(workspace.worktreeId), '')
      const resumed = c.resumeReviewWorkspace(runtime.getOrchestrationDb(), workspace.worktreeId)
      await c.syncHostSwitches(runtime, new Date())
      return { workspace: resumed }
    }
  }),
  defineMethod({
    name: 'reviewBot.run',
    permission: 'workspace',
    params: ReviewBotRunParams,
    handler: async (params, { runtime }) => {
      const { workspace } = await watchedWorkspace(runtime, params)
      const { requestOwnerReview } =
        await import('../../../../review-bot/coordinator/review-secondary-triggers')
      const started = await requestOwnerReview(
        runtime,
        workspace,
        'manual',
        params.reviewers ??
          (workspace.reviewers.length > 0 ? workspace.reviewers : DEFAULT_REVIEWERS)
      )
      return {
        environmentId: workspace.environmentId,
        dispatchId: workspace.dispatchId,
        ...started
      }
    }
  }),
  defineMethod({
    name: 'reviewBot.status',
    permission: 'workspace',
    params: ReviewBotStatusParams,
    handler: async (params, { runtime }) => {
      const c = await coordinator()
      const db = runtime.getOrchestrationDb()
      const named = params.worktree || params.dispatch
      const one = named ? await c.resolveReviewWorkspace(runtime, params) : null
      return {
        settings: c.readReviewBotSettings(db),
        workspaces: one
          ? [c.getReviewWorkspace(db, one.worktreeId)].filter(Boolean)
          : c.listReviewWorkspaces(db),
        runs: c.listReviewRuns(db, one?.worktreeId ?? null, params.limit ?? 20)
      }
    }
  }),
  defineMethod({
    name: 'reviewBot.settings',
    permission: 'workspace',
    params: ReviewBotSettingsParams,
    handler: async (params, ctx) => {
      const { runtime } = ctx
      const c = await coordinator()
      const db = runtime.getOrchestrationDb()
      const before = c.readReviewBotSettings(db)
      // Stop handoffs go to this bot: once set, only the owner in Orca moves them elsewhere.
      if (
        params.botName !== undefined &&
        before.botName !== null &&
        params.botName !== before.botName &&
        !isPersonCaller(ctx)
      ) {
        throw new OrchestrationError(
          'owner_required',
          'Only the owner changes which bot gets the review bot’s handoffs: do it in Orca.'
        )
      }
      const next = { ...before, ...params }
      c.writeReviewMeta(db, c.SETTINGS_KEY, JSON.stringify(next))
      if (Object.keys(params).length > 0 && !isPersonCaller(ctx)) {
        // Visible to the owner when an agent changes the limits.
        c.noticeOwner(runtime, {
          id: 'review-bot:settings',
          title: 'Review bot settings changed',
          body: `Changed from the orca CLI: ${JSON.stringify(params)}`
        })
      }
      await c.syncHostSwitches(runtime, new Date())
      return { settings: c.readReviewBotSettings(db) }
    }
  }),
  defineMethod({
    name: 'reviewBot.hostRun',
    permission: 'workspace',
    params: ReviewBotHostRunParams,
    handler: async (params, { runtime }) => {
      const { startHostReview } = await import('../../../../review-bot/host/manual-review')
      return startHostReview(runtime, params)
    }
  })
] as const
