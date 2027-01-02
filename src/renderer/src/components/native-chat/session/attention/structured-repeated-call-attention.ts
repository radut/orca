/** Tell a person an agent keeps making one tool call, on the same path as a chat's other news. */
import type { AgentSessionRepeatedCallAttention } from '#shared/agent-session/view/agent-session-turn-completion-wire'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import {
  notificationExecutionHostForOwner,
  notificationSourceForOwner,
  notificationWorkspaceExecutionHostForOwner
} from '#shared/notifications/notification-source'
import { chatPaneKey } from '#shared/agent-session/view/structured-agent-session-projection'
import { applyAgentAttention, resolveAgentAttention } from '@/attention/agent-attention-policy'
import {
  deliverAgentAttentionNotification,
  readAgentAttentionNotificationSound
} from '@/attention/agent-attention-notification-delivery'
import { resolveNotificationTabOwner } from '@/attention/notification-subject-owner'
import { getNotificationWorkspaceLabels } from '@/attention/notification-workspace-labels'
import { isWorktreeNotificationDeliveryMuted } from '@/attention/worktree-notification-mute'
import { readStructuredChatTabName } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import type { StructuredTab } from '@/runtime/native-chat/tab-inventory/structured-agent-session-tabs'
import { useAppStore } from '@/store'
import { createStructuredAttentionSurface } from './structured-attention-surface'

export function dispatchStructuredRepeatedCallAttention(
  tab: StructuredTab,
  repeated: AgentSessionRepeatedCallAttention,
  subscriptionTarget: RuntimeClientTarget
): void {
  if (repeated.sessionId !== tab.entityId) {
    return
  }
  const state = useAppStore.getState()
  const paneKey = chatPaneKey(tab.entityId)
  const decision = resolveAgentAttention(
    {
      subject: { workspaceId: tab.worktreeId, surfaceKey: paneKey },
      reason: 'agent-completion',
      // The turn still runs: this is a heads-up, not a settled turn that earns unread.
      settlesTurn: false,
      hasFreshActivityEvidence: true
    },
    createStructuredAttentionSurface(state)
  )
  applyAgentAttention(decision, {
    unread: () => {},
    requestDelivery: (request) => {
      if (isWorktreeNotificationDeliveryMuted(useAppStore.getState(), request.workspaceId)) {
        return
      }
      const owner =
        subscriptionTarget.kind === 'environment'
          ? { executionHostId: null, runtimeEnvironmentId: subscriptionTarget.environmentId }
          : resolveNotificationTabOwner(state, tab)
      const executionHost = notificationExecutionHostForOwner(owner)
      const tabLabel = readStructuredChatTabName(tab, state)
      const row = state.agentStatusByPaneKey.get(paneKey)
      const notificationId = `repeated-tool-call:${repeated.alertId}`
      deliverAgentAttentionNotification(
        {
          source: 'agent-task-complete',
          surface: 'agent-session',
          notificationId,
          attentionKey: notificationId,
          worktreeId: request.workspaceId,
          workspaceExecutionHostId: notificationWorkspaceExecutionHostForOwner(owner),
          ...(executionHost ? { executionHost } : {}),
          paneKey: request.subjectKey ?? undefined,
          ...getNotificationWorkspaceLabels(state, request.workspaceId, tabLabel),
          notificationSourceId: notificationSourceForOwner(owner, state),
          terminalTitle: tabLabel,
          isActiveWorktree: request.workspaceIsActive,
          ...(row?.agentType ? { agentType: row.agentType } : {}),
          agentState: 'blocked',
          agentRepeatedCalls: repeated.count
        },
        readAgentAttentionNotificationSound(state.settings ?? {})
      )
    }
  })
}
