import type { ActivityMarks } from '../activity-marks/activity-mark-patch'

type SnoozeMarks = Partial<Pick<ActivityMarks, 'snoozedAtByPaneKey' | 'hiddenAtByPaneKey'>>

/** Whether the user set this pane aside: it stays out of the lists and badges until it comes back. */
export function isAgentPaneSetAside(marks: SnoozeMarks, paneKey: string): boolean {
  return (
    marks.snoozedAtByPaneKey?.[paneKey] !== undefined ||
    marks.hiddenAtByPaneKey?.[paneKey] !== undefined
  )
}

/** `items` less the set-aside panes; the same array when none is. */
export function withoutSetAsidePanes<T extends { paneKey: string }>(
  items: T[],
  marks: SnoozeMarks
): T[] {
  const listed = items.filter((item) => !isAgentPaneSetAside(marks, item.paneKey))
  return listed.length === items.length ? items : listed
}

/** Whether the agent answered a snooze stamped at `snoozedAt`: it finished a turn or asked for input since. */
export function agentAnsweredSnooze(
  status: {
    state: string
    stateStartedAt: number
    sessionBoundary?: boolean
    restoredUnconfirmed?: boolean
  },
  snoozedAt: number
): boolean {
  // A reconnect's idle or a restart's restored state restates an old turn; neither is a reply.
  if (status.state === 'working' || status.sessionBoundary || status.restoredUnconfirmed) {
    return false
  }
  return status.stateStartedAt > snoozedAt
}
