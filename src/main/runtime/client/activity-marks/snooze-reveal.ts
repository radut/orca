import { agentAnsweredSnooze } from '../../../../shared/agent-status/presentation/agent-snooze'
import type { ActivityMarkRegistry } from './activity-mark-registry'

type PaneStatus = Parameters<typeof agentAnsweredSnooze>[0] & { paneKey: string }

/** Ends a pane's snooze on the host when its agent next finishes or asks, so every device shows it again. */
export function endSnoozesOnReply(
  registry: Pick<ActivityMarkRegistry, 'marks' | 'apply'>,
  subscribe: (listener: (paneKey: string) => void) => () => void,
  readStatuses: (paneKeys: readonly string[]) => readonly PaneStatus[]
): () => void {
  return subscribe((paneKey) => {
    const snoozedAt = registry.marks().snoozedAtByPaneKey[paneKey]
    if (snoozedAt === undefined) {
      return
    }
    const answered = readStatuses([paneKey]).some(
      (status) => status.paneKey === paneKey && agentAnsweredSnooze(status, snoozedAt)
    )
    if (answered) {
      registry.apply({ snoozedAtByPaneKey: { [paneKey]: null } })
    }
  })
}
