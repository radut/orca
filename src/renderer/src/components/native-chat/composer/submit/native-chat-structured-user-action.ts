import { emitNativeChatMessageSent } from '@/components/native-chat/telemetry/native-chat-telemetry'
import { useAppStore } from '@/store'
import { noteWorktreeAgentActivity } from '@/store/slices/worktrees/session/worktree-agent-activity'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { NativeChatStructuredComposerTransport } from './native-chat-structured-composer-transport'
import { reopenDoneWorkspaceOnChatSend } from './native-chat-send-reopens-done-workspace'

// User admission owns reveal; draft consumption belongs only to draft submission.
export function completeNativeChatStructuredUserAction(
  agent: AgentType,
  transport: NativeChatStructuredComposerTransport,
  reveal: (() => void) | undefined,
  /** False for a host command (options, goal, /clear): only a message resumes a Done workspace. */
  sentMessage: boolean
): void {
  emitNativeChatMessageSent({ agent, runtime: transport.runtime })
  if (sentMessage) {
    reopenStructuredChatWorkspace(transport)
  }
  if (transport.worktreeId) {
    noteWorktreeAgentActivity(useAppStore.getState(), transport.worktreeId)
    // A bump holds the active workspace's place; a sent message is deliberate work and may move it.
    useAppStore.setState((s) => ({ sortEpoch: s.sortEpoch + 1 }))
  }
  reveal?.()
}

export function reopenStructuredChatWorkspace(
  transport: NativeChatStructuredComposerTransport
): void {
  reopenDoneWorkspaceOnChatSend({
    worktreeId: transport.worktreeId,
    runtime: transport.runtime,
    runtimeEnvironmentId: transport.runtimeEnvironmentId
  })
}
