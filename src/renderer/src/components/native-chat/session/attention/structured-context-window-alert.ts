import {
  notificationExecutionHostForOwner,
  notificationSourceForOwner,
  notificationWorkspaceExecutionHostForOwner
} from '../../../../../../shared/notifications/notification-source'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentSessionTurnCompletion } from '../../../../../../shared/agent-session/view/agent-session-turn-completion-wire'
import { ContextWindowAlertArming } from '../../../../../../shared/notifications/context-window-alert'
import { chatPaneKey } from '../../../../../../shared/agent-session/view/structured-agent-session-projection'
import { resolveNotificationTabOwner } from '@/attention/notification-subject-owner'
import {
  deliverAgentAttentionNotification,
  readAgentAttentionNotificationSound
} from '@/attention/agent-attention-notification-delivery'
import {
  isTabNotificationDeliveryMuted,
  isWorktreeNotificationDeliveryMuted
} from '@/attention/worktree-notification-mute'
import { isWorkspaceNotificationMutedBySidebarFilters } from '@/attention/hidden-workspace-notification-mute'
import { getNotificationWorkspaceLabels } from '@/attention/notification-workspace-labels'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { readStructuredChatTabName } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import type { StructuredTab } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import { useAppStore } from '@/store'

const arming = new ContextWindowAlertArming()

/** One desktop alert when a settled turn leaves the chat's reported context use past the user's threshold. */
export function dispatchStructuredContextWindowAlert(
  tab: StructuredTab,
  completion: AgentSessionTurnCompletion,
  subscriptionTarget: RuntimeClientTarget
): void {
  const { context } = completion
  const state = useAppStore.getState()
  const threshold = state.settings?.notifications?.contextWindowAlertPercent
  if (
    !context ||
    completion.sessionId !== tab.entityId ||
    threshold == null ||
    !arming.observe(tab.entityId, context.percentage, threshold) ||
    isWorktreeNotificationDeliveryMuted(state, tab.worktreeId) ||
    isTabNotificationDeliveryMuted(state, tab.id) ||
    isWorkspaceNotificationMutedBySidebarFilters(state, readRuntimeStatuses(), tab.worktreeId)
  ) {
    return
  }
  const owner =
    subscriptionTarget.kind === 'environment'
      ? { executionHostId: null, runtimeEnvironmentId: subscriptionTarget.environmentId }
      : resolveNotificationTabOwner(state, tab)
  const executionHost = notificationExecutionHostForOwner(owner)
  const paneKey = chatPaneKey(tab.entityId)
  const tabLabel = readStructuredChatTabName(tab, state)
  const agentType = state.agentStatusByPaneKey.get(paneKey)?.agentType
  deliverAgentAttentionNotification(
    {
      source: 'context-window',
      surface: 'agent-session',
      // Its own burst key, so the turn's completion alert cannot swallow it.
      attentionKey: `context-window:${completion.sessionId}:${completion.turnId}`,
      worktreeId: tab.worktreeId,
      workspaceExecutionHostId: notificationWorkspaceExecutionHostForOwner(owner),
      ...(executionHost ? { executionHost } : {}),
      paneKey,
      ...getNotificationWorkspaceLabels(state, tab.worktreeId, tabLabel),
      notificationSourceId: notificationSourceForOwner(owner, state),
      terminalTitle: tabLabel,
      isActiveWorktree: state.activeWorktreeId === tab.worktreeId,
      ...(agentType ? { agentType } : {}),
      contextPercentage: context.percentage,
      ...(context.compact ? { contextCompact: true as const } : {})
    },
    readAgentAttentionNotificationSound(state.settings ?? {})
  )
}
