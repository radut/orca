import { useMemo } from 'react'
import { withoutSetAsidePanes } from '../../../../../shared/agent-status/presentation/agent-snooze'
import type { ActivityMarks } from '../../../../../shared/agent-status/activity-marks/activity-mark-patch'

/** Filtered after history, so a set-aside thread is never saved as closed. */
export function useWithoutSetAsideThreads<T extends { paneKey: string }>(
  history: { threads: T[]; doneThreads: T[] },
  {
    snoozedAtByPaneKey,
    hiddenAtByPaneKey
  }: Pick<ActivityMarks, 'snoozedAtByPaneKey' | 'hiddenAtByPaneKey'>
): { threads: T[]; doneThreads: T[] } {
  const threads = useMemo(
    () => withoutSetAsidePanes(history.threads, { snoozedAtByPaneKey, hiddenAtByPaneKey }),
    [history.threads, snoozedAtByPaneKey, hiddenAtByPaneKey]
  )
  const doneThreads = useMemo(
    () => withoutSetAsidePanes(history.doneThreads, { snoozedAtByPaneKey, hiddenAtByPaneKey }),
    [history.doneThreads, snoozedAtByPaneKey, hiddenAtByPaneKey]
  )
  return { threads, doneThreads }
}
