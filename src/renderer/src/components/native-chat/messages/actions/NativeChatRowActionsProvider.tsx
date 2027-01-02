import { ownWorkspaceValues } from '@/lib/workspace/ownership/own-workspace-entries'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { useMemo } from 'react'
import { useAppStoreWithHostStatuses } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { selectNativeChatForkSourceOpenable } from './native-chat-fork-source-openable'
import { openDesktopStructuredSession } from '@/lib/agent-session/open/activate-ai-vault-structured-session'
import {
  NativeChatForkContext,
  NativeChatForkedFromContext,
  NativeChatSideChatForkPointContext
} from '@/components/native-chat/messages/actions/native-chat-fork-context'
import { NativeChatTurnStopContext } from '@/components/native-chat/messages/notices/native-chat-turn-stop-context'
import { NativeChatRewindContext } from '@/components/native-chat/messages/actions/native-chat-rewind-context'
import { useNativeChatTabOwnerWorktreeId } from '@/lib/agent-session/tab-identity/use-native-chat-tab-owner'
import type { NativeChatStructuredViewProps } from '@/components/native-chat/native-chat-view-types'
import type { NativeChatRewindSurface } from '@/components/native-chat/messages/actions/use-native-chat-rewind-host'
import type { NativeChatPaneForks } from '@/components/native-chat/messages/actions/use-native-chat-fork'
import { useAppStore } from '@/store'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { NativeChatForkWindowHost } from './fork-window/NativeChatForkWindow'
import { nativeChatWorktreeForkSource } from './native-chat-worktree-fork'
import { useNativeChatWorktreeForkRequest } from './native-chat-worktree-fork-requests'
import type { NativeChatStructuredComposerTransport } from '@/components/native-chat/composer/submit/native-chat-structured-composer-transport'
import {
  NativeChatFollowUpSendContext,
  useNativeChatFollowUpSend
} from '../follow-up/native-chat-follow-up-send'

/** The chat tab's title, as a subagent addresses its report. */
function chatTabLabel(tabId: string, worktreeId: string): string | undefined {
  const tab = useAppStore
    .getState()
    .unifiedTabsByWorktree[worktreeId]?.find((entry) => entry.id === tabId)
  return tab ? tab.customLabel || tab.label || undefined : undefined
}

/** The workspace showing a chat's tab; a fork into a new worktree lives apart from its source. */
function openChatWorkspaceId(sessionId: string, fallback: string): string {
  const tabs = ownWorkspaceValues(useAppStore.getState().unifiedTabsByWorktree).flat()
  return (
    tabs.find((tab) => tab.contentType === 'agent-session' && tab.entityId === sessionId)
      ?.worktreeId ?? fallback
  )
}
import {
  NativeChatTurnUndoContext,
  useNativeChatTurnUndoSurface
} from '@/components/native-chat/tools/diffs/turn-undo/native-chat-turn-undo-context'
import type { NativeChatHandOff } from '@/components/native-chat/pane/actions/use-native-chat-hand-off'
import {
  NativeChatHandOffContext,
  useNativeChatHandOffContextValue
} from '@/components/native-chat/messages/notices/native-chat-hand-off-context'
import {
  NativeChatWaitingAgentMailContext,
  NativeChatWaitingAgentMailRowsContext,
  type NativeChatWaitingAgentMail
} from '@/components/native-chat/queue/NativeChatWaitingAgentMailActions'

/** What the pane's transcript rows offer: rewind on prompts, fork on responses, the chat a
 *  "Forked from" divider opens, Steer and Delete on other agents' waiting mail, and Hand off. */
export function NativeChatRowActionsProvider({
  pane,
  chat,
  forks,
  messages,
  working,
  hasOlder,
  usageLimited,
  handOff,
  stopTurn,
  children
}: {
  /** With the composer's transport: card clicks and other transcript sends go through it. */
  pane: Pick<NativeChatStructuredViewProps, 'tabId' | 'agent' | 'target' | 'sessionId'> & {
    transport: NativeChatStructuredComposerTransport
  }
  chat: {
    rewind: { surface: NativeChatRewindSurface | undefined }
    waitingAgentMail: NativeChatWaitingAgentMail
    waitingAgentRows: readonly NativeChatMessage[]
  }
  /** The session's fork, shared with its `/fork` and `/btw` commands. */
  forks: NativeChatPaneForks
  /** The transcript a Fork window cuts from. */
  messages: readonly NativeChatMessage[]
  /** The chat is working, so no finished turn's files may be undone yet. */
  working: boolean
  /** The chat has older messages than `messages` holds. */
  hasOlder: boolean
  /** Every Fork window, however it opens, suggests another agent at a usage limit. */
  usageLimited: boolean
  /** The pane's Hand off to agent, which a declined turn's notice offers. */
  handOff: NativeChatHandOff
  /** The composer's Stop, for a notice that offers it. */
  stopTurn?: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const worktreeId = useNativeChatTabOwnerWorktreeId(pane.tabId)
  const handOffAction = useNativeChatHandOffContextValue(handOff)
  const { agent, target } = pane
  const subagentOffered =
    forks.fork !== undefined &&
    forks.fork.support.kind !== 'none' &&
    forks.fork.subagentOffered !== false
  useNativeChatWorktreeForkRequest(pane.tabId, forks.fork?.openWorktreeForkLatest, subagentOffered)
  const followUp = useNativeChatFollowUpSend(pane.transport, agent)
  const turnUndo = useNativeChatTurnUndoSurface(target, pane.sessionId, agent, working)
  // An unreachable host cannot open the source, so its divider shows plain words until it returns.
  const sourceOpenable = useAppStoreWithHostStatuses(
    (state, statuses) =>
      worktreeId !== null && selectNativeChatForkSourceOpenable(state, statuses, worktreeId, target)
  )
  // A fork and its source share a host; a fork into a new worktree has its source open elsewhere.
  const openSource = useMemo(
    () =>
      worktreeId && sourceOpenable
        ? (sourceSessionId: string) =>
            void openDesktopStructuredSession(
              {
                kind: 'history',
                structuredSession: {
                  sessionId: sourceSessionId,
                  workspaceId: openChatWorkspaceId(sourceSessionId, worktreeId)
                },
                agent
              },
              { target, retry: 'open' }
            )
        : undefined,
    [agent, target, worktreeId, sourceOpenable]
  )
  return (
    <NativeChatRewindContext.Provider value={chat.rewind.surface}>
      <NativeChatForkContext.Provider value={forks.fork}>
        <NativeChatSideChatForkPointContext.Provider value={forks.sideChat?.reportForkPoint}>
          <NativeChatForkedFromContext.Provider value={openSource}>
            <NativeChatWaitingAgentMailContext.Provider value={chat.waitingAgentMail}>
              <NativeChatWaitingAgentMailRowsContext.Provider value={chat.waitingAgentRows}>
                <NativeChatHandOffContext.Provider value={handOffAction}>
                  <NativeChatFollowUpSendContext value={followUp}>
                    <NativeChatTurnUndoContext value={turnUndo}>
                      <NativeChatTurnStopContext.Provider value={stopTurn}>
                        {children}
                      </NativeChatTurnStopContext.Provider>
                    </NativeChatTurnUndoContext>
                  </NativeChatFollowUpSendContext>
                </NativeChatHandOffContext.Provider>
              </NativeChatWaitingAgentMailRowsContext.Provider>
            </NativeChatWaitingAgentMailContext.Provider>
            {forks.fork?.worktreeForkDialog && worktreeId && isTuiAgent(agent) ? (
              <NativeChatForkWindowHost
                dialog={forks.fork.worktreeForkDialog}
                source={{
                  kind: 'structured',
                  agent,
                  sessionId: pane.sessionId,
                  // An agent that can't copy its chat still forks, with a recap only.
                  cutsHere: forks.fork.support.kind !== 'none',
                  worktreeId,
                  target,
                  label: chatTabLabel(pane.tabId, worktreeId) ?? agent,
                  usageLimited,
                  subagentOffered,
                  newWorktreeOffered:
                    forks.fork.worktreeForkOffered === true &&
                    nativeChatWorktreeForkSource(worktreeId) !== null,
                  destinationOffered:
                    forks.fork.support.kind !== 'none' && forks.fork.worktreeForkOffered === true,
                  messages: () => messages,
                  earlierUnloaded: hasOlder,
                  cutThrough: (throughItemId) => throughItemId,
                  request: forks.fork.request
                }}
              />
            ) : null}
          </NativeChatForkedFromContext.Provider>
        </NativeChatSideChatForkPointContext.Provider>
      </NativeChatForkContext.Provider>
    </NativeChatRewindContext.Provider>
  )
}
