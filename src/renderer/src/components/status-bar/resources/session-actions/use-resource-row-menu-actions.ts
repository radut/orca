import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { useAppStore } from '../../../../store/index'
import { sleepWorktreesConfirmingTwins } from '../../../sidebar/workspace-actions/sleep/sleep-worktrees-confirming-twins'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type { UnifiedSessionRow } from '../workspace-attribution/resource-usage-merge-types'
import type { ResourceKillConfirm } from './resource-session-kill-confirmation'

/** What a Resources row's context menu does beyond the row's own buttons. */
export function useResourceRowMenuActions({
  setKillConfirm,
  setOpen,
  sessionsRereading
}: {
  setKillConfirm: Dispatch<SetStateAction<ResourceKillConfirm | null>>
  setOpen: Dispatch<SetStateAction<boolean>>
  /** A list being read again can't name which terminal holds an id, so it ends nothing. */
  sessionsRereading: boolean
}) {
  const sessionsRereadingRef = useRef(sessionsRereading)
  useEffect(() => {
    sessionsRereadingRef.current = sessionsRereading
  }, [sessionsRereading])

  // Every terminal a workspace or project row holds goes through the single kill's confirm.
  const handleKillAllSessions = useCallback(
    (label: string, sessions: readonly UnifiedSessionRow[]): void => {
      const targets = sessions.filter((session) => !session.readOnly)
      if (targets.length > 0 && !sessionsRereadingRef.current) {
        setKillConfirm({ label, sessions: targets, single: false })
      }
    },
    [setKillConfirm]
  )

  const sleepWorkspaces = useCallback(
    (worktrees: readonly Worktree[]): void => {
      // A twin's confirm is an app dialog the open popover would cover.
      if (sleepWorktreesConfirmingTwins(useAppStore.getState(), worktrees) === 'confirming') {
        setOpen(false)
      }
    },
    [setOpen]
  )

  return { handleKillAllSessions, sleepWorkspaces }
}

export type ResourceRowMenuActions = ReturnType<typeof useResourceRowMenuActions>
