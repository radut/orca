import type { AiReviewSettings } from '#shared/ai-review/ai-review-types'
import { getRuntimeDesktopSurface } from '../../../../construction/runtime-desktop-surface'
import type { OrcaRuntimeService } from '../../../../orca-runtime'
import type { AiReviewHost } from '../../../../../ai-review/ai-review-host'
import { OWNER_RPC_CALLER_SCOPE } from '../../../callers/rpc-caller-scope'

/** The review host backed by this process's runtime; RPC methods and in-process triggers share it. */
export function runtimeAiReviewHost(runtime: OrcaRuntimeService): AiReviewHost {
  return {
    resolveTarget: async (selector) => {
      const target = await runtime.parts.commands.resolveAiReviewTarget(selector)
      const instanceId = runtime.parts.host
        .requireStore()
        .getWorktreeMeta(target.worktreeId)?.instanceId
      return instanceId ? { ...target, instanceId } : target
    },
    readNotes: (worktreeId) =>
      runtime.parts.host.requireStore().getWorktreeMeta(worktreeId)?.diffComments,
    readInstanceId: (worktreeId) =>
      runtime.parts.host.requireStore().getWorktreeMeta(worktreeId)?.instanceId,
    // Same shape worktree.set sends: the base lets the store merge edits made while the reviewer ran.
    writeNotes: async (selector, next, base, beforeCommit) => {
      let stored = false
      try {
        await runtime.parts.workspaces.updateManagedWorktreeMeta(
          selector,
          { diffComments: next, ...(base !== undefined ? { diffCommentsBase: base } : {}) },
          OWNER_RPC_CALLER_SCOPE,
          {
            beforeCommit,
            afterCommit: () => {
              stored = true
            }
          }
        )
      } catch (error) {
        // Once the store took the notes, a failed re-read or notification is not a failed save.
        if (!stored) {
          throw error
        }
      }
    },
    notify: (title, body) => {
      getRuntimeDesktopSurface().showNotification({ title, body })
    },
    translate: (key, fallback, values) =>
      getRuntimeDesktopSurface().translateNotification?.(key, fallback, values)
  }
}

export type AiAutoReviewState = {
  worktreeId: string
  enabled: boolean
  reviewers: string[]
  /** Why it was last turned off, e.g. by a loop guard; cleared when turned on. */
  reason?: string
}

type AutoReviewEntry = NonNullable<AiReviewSettings['autoReview']>[string]

function stateOf(worktreeId: string, entry: AutoReviewEntry | undefined): AiAutoReviewState {
  return {
    worktreeId,
    enabled: entry !== undefined && entry.enabled !== false,
    reviewers: entry?.reviewers ?? [],
    ...(entry?.reason ? { reason: entry.reason } : {})
  }
}

/** The per-workspace opt-in for review after agent turns, as saved on this host. */
export async function readAiAutoReview(
  runtime: OrcaRuntimeService,
  worktree: string
): Promise<AiAutoReviewState> {
  const target = await runtime.parts.commands.resolveAiReviewTarget(worktree)
  return stateOf(target.worktreeId, target.hostSettings?.autoReview?.[target.worktreeId])
}

export async function writeAiAutoReview(
  runtime: OrcaRuntimeService,
  worktree: string,
  change: { enabled: boolean; reviewers?: string[]; reason?: string }
): Promise<AiAutoReviewState> {
  const target = await runtime.parts.commands.resolveAiReviewTarget(worktree)
  const store = runtime.parts.host.requireStore()
  if (!store.updateSettings) {
    throw new Error('This host cannot save settings.')
  }
  const saved = store.getSettings().aiReview ?? {}
  const { [target.worktreeId]: previous, ...others } = saved.autoReview ?? {}
  const reviewers = change.reviewers ?? previous?.reviewers ?? ['claude']
  // Turning it off with a reason keeps the entry, so the owner sees why; without one it is dropped.
  const entry: AutoReviewEntry | undefined = change.enabled
    ? { reviewers }
    : change.reason
      ? { reviewers, enabled: false, reason: change.reason }
      : undefined
  const autoReview = entry ? { ...others, [target.worktreeId]: entry } : others
  store.updateSettings({ aiReview: { ...saved, autoReview } })
  return stateOf(target.worktreeId, entry)
}
