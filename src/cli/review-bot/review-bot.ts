import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { getOptionalStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import {
  getOptionalWorktreeSelector,
  resolveCurrentWorktreeSelector
} from '../workspace-selection/workspace-selector'

type Workspace = {
  worktreeId: string
  environmentId: string
  dispatchId: string | null
  optedIn: boolean
  reviewers: string[]
  state: string
  waitingReason: string | null
  rounds: number
}
type Run = {
  worktreeId: string
  trigger: string
  head: string
  state: string
  findingCount: number
  receivedAt: string
}

/** --dispatch names a worker's workspace on any host; else --worktree or the current one here. */
async function workspaceParams(
  ctx: HandlerContext
): Promise<{ worktree?: string; dispatch?: string }> {
  const dispatch = getOptionalStringFlag(ctx.flags, 'dispatch')
  if (dispatch) {
    return { dispatch }
  }
  const explicit = await getOptionalWorktreeSelector(ctx.flags, 'worktree', ctx.cwd, ctx.client)
  if (explicit) {
    return { worktree: explicit }
  }
  if (ctx.client.isRemote) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Remote review-bot commands need --worktree or --dispatch.'
    )
  }
  return { worktree: await resolveCurrentWorktreeSelector(ctx.cwd, ctx.client) }
}

function reviewers(ctx: HandlerContext): { reviewers?: string[] } {
  const flag = getOptionalStringFlag(ctx.flags, 'reviewer')
  const ids = flag
    ?.split(',')
    .map((id) => id.trim())
    .filter(Boolean)
  return ids && ids.length > 0 ? { reviewers: ids } : {}
}

function formatWorkspace(w: Workspace | null): string {
  if (!w) {
    return 'Not watched.'
  }
  const state = w.state === 'waiting_owner' ? `waiting for you: ${w.waitingReason ?? ''}` : w.state
  return `${w.optedIn ? 'watched' : 'not watched'}  ${w.worktreeId}  host ${w.environmentId}  reviewers ${w.reviewers.join(',')}  ${state}  rounds ${w.rounds}`
}

function nullableInt(ctx: HandlerContext, flag: string): Record<string, number | null> {
  const raw = getOptionalStringFlag(ctx.flags, flag)
  if (raw === undefined) {
    return {}
  }
  const key = flag === 'auto-fix-rounds' ? 'autoFixRounds' : 'dailyReviews'
  if (raw === 'off') {
    return { [key]: null }
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1) {
    throw new RuntimeClientError('invalid_argument', `--${flag} takes a whole number or off.`)
  }
  return { [key]: value }
}

function settingsParams(ctx: HandlerContext): Record<string, unknown> {
  const quiet = getOptionalStringFlag(ctx.flags, 'quiet-hours')
  const bot = getOptionalStringFlag(ctx.flags, 'bot')
  let quietHours: Record<string, unknown> = {}
  if (quiet !== undefined) {
    const match = /^(\d\d:\d\d)-(\d\d:\d\d)$/.exec(quiet)
    if (quiet !== 'off' && !match) {
      throw new RuntimeClientError('invalid_argument', '--quiet-hours takes HH:MM-HH:MM or off.')
    }
    quietHours = { quietHours: match ? { from: match[1], to: match[2] } : null }
  }
  return {
    ...nullableInt(ctx, 'auto-fix-rounds'),
    ...nullableInt(ctx, 'daily-reviews'),
    ...quietHours,
    ...(bot !== undefined ? { botName: bot === 'off' ? null : bot } : {})
  }
}

/** What a workspace command sends besides the workspace. */
type WorkspaceCallExtra = { reviewers?: string[]; code?: string }

async function callWorkspace(
  ctx: HandlerContext,
  method: string,
  extra: WorkspaceCallExtra = {}
): Promise<void> {
  const result = await ctx.client.call<{ workspace: Workspace | null }>(method, {
    ...(await workspaceParams(ctx)),
    ...extra
  })
  printResult(result, ctx.json, ({ workspace }) => formatWorkspace(workspace))
}

export const REVIEW_BOT_HANDLERS: Record<string, CommandHandler> = {
  'review-bot watch': (ctx) => callWorkspace(ctx, 'reviewBot.watch', reviewers(ctx)),
  'review-bot unwatch': (ctx) => callWorkspace(ctx, 'reviewBot.unwatch'),
  'review-bot resume': (ctx) => {
    const code = getOptionalStringFlag(ctx.flags, 'code')
    return callWorkspace(ctx, 'reviewBot.resume', code ? { code } : {})
  },
  'review-bot run': async (ctx) => {
    const started = await ctx.client.call<{ environmentId: string; commit: string; tree: string }>(
      'reviewBot.run',
      { ...(await workspaceParams(ctx)), ...reviewers(ctx) }
    )
    printResult(
      started,
      ctx.json,
      ({ environmentId, commit }) =>
        `Reviewing ${commit.slice(0, 12)} on host ${environmentId}; findings land as diff notes there and go to its worker.`
    )
  },
  'review-bot status': async (ctx) => {
    const named =
      getOptionalStringFlag(ctx.flags, 'dispatch') ?? getOptionalStringFlag(ctx.flags, 'worktree')
    const limit = Number(getOptionalStringFlag(ctx.flags, 'limit') ?? '20')
    const result = await ctx.client.call<{
      settings: object
      workspaces: Workspace[]
      runs: Run[]
    }>('reviewBot.status', {
      ...(named ? await workspaceParams(ctx) : {}),
      limit: Number.isInteger(limit) ? limit : 20
    })
    printResult(result, ctx.json, ({ settings, workspaces, runs }) =>
      [
        `Settings: ${JSON.stringify(settings)}`,
        ...(workspaces.length > 0 ? workspaces.map(formatWorkspace) : ['No workspace is watched.']),
        ...runs.map(
          (run) =>
            `  ${run.receivedAt}  ${run.trigger}  ${run.head.slice(0, 10)}  ${run.state}  ${run.findingCount} findings`
        )
      ].join('\n')
    )
  },
  'review-bot settings': async (ctx) => {
    const result = await ctx.client.call<{ settings: object }>(
      'reviewBot.settings',
      settingsParams(ctx)
    )
    printResult(result, ctx.json, ({ settings }) => JSON.stringify(settings, null, 2))
  }
}
