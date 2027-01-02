import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { isTuiAgent } from '../../../src/shared/agent-launch/catalog/tui-agent-config'
import { buildAgentSessionContinuationPrompt } from '../../../src/shared/agent-session/conversation-context/agent-session-continuation'
import { buildAgentSessionHandoffContext } from '../../../src/shared/native-chat/transcript/agent-session-handoff-context'
import { AgentHistoryHandoffDrawer } from '../agent-history/AgentHistoryHandoffSheet'
import { useHostUpdateToast } from '../host-update-notice/HostUpdateNotice'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { triggerError, triggerSelection } from '../platform/haptics/haptics'
import {
  launchAgentInExistingWorkspace,
  supportsMobileExistingAgentLaunch
} from './agent-launch/mobile-existing-agent-launch'
import { useOpenLaunchedAgent } from './agent-launch/launched-agent-opener'
import {
  agentPromptNotSentMessage,
  agentStartedMessage,
  promptedAgentLaunchResult
} from './agent-launch/mobile-prompted-agent-launch'
import type { MobileNewTabAgentOption } from './agent-launch/mobile-new-tab-agent-options'
import type { MobileSessionGroups } from './mobile-session-groups'

type Prepared = { prompt: string; title: string; worktreeId: string }

type SwitchAgentController = Pick<
  MobileSessionGroups,
  'route' | 'connection' | 'selection' | 'feedback' | 'nativeChat'
>

/** Desktop's usage-limit Switch agent: hands this chat's context to an agent the person picks. */
export function useMobileChatSwitchAgent(controller: SwitchAgentController): {
  open: (() => void) | undefined
  drawer: ReactNode
} {
  const t = useMobileTranslation()
  const { client, connState, hostCapabilities } = controller.connection
  const { hostId, worktreeId } = controller.route
  const hostUpdateLine = useHostUpdateToast(hostId).message
  const openLaunchedAgent = useOpenLaunchedAgent()
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [visible, setVisible] = useState(false)
  // The controller is rebuilt each render; the press reads the chat as it is then.
  const latest = useRef(controller)
  useLayoutEffect(() => {
    latest.current = controller
  })
  const toast = useCallback((message: string) => {
    triggerError()
    latest.current.feedback.showToast(message, 3000)
  }, [])
  const agent = controller.nativeChat.nativeChatController.nativeChatAgent
  const supported =
    client !== null &&
    Boolean(worktreeId) &&
    isTuiAgent(agent ?? '') &&
    supportsMobileExistingAgentLaunch(hostCapabilities)

  const open = useCallback(() => {
    const c = latest.current
    const chat = c.nativeChat.nativeChatController
    const tab = c.selection.activeSessionTab
    const sourceAgent = chat.nativeChatAgent
    if (!sourceAgent || !isTuiAgent(sourceAgent) || !c.route.worktreeId) {
      return
    }
    const title = tab?.type === 'agent-session' ? tab.title : ''
    const prompt = buildAgentSessionContinuationPrompt(
      {
        sourceKind: 'chat',
        sourceAgent,
        sourceTitle: title || undefined,
        capturedText: buildAgentSessionHandoffContext(chat.nativeChatSession.messages)
      },
      'focused'
    )
    if (!prompt) {
      toast(
        t(
          'agentHistory.handoff.noContext',
          'No session context is available to continue in a new session.'
        )
      )
      return
    }
    setPrepared({ prompt, title, worktreeId: c.route.worktreeId })
    setVisible(true)
  }, [t, toast])

  const pick = useCallback(
    async (option: MobileNewTabAgentOption, picked: Prepared): Promise<void> => {
      setPrepared(null)
      const c = latest.current
      const { client: hostClient, hostCapabilities: capabilities } = c.connection
      if (!hostClient) {
        toast(t('agentHistory.panel.waitingForHost', 'Waiting for host...'))
        return
      }
      // A custom chat agent can't take a launch prompt here, as in the history hand-off.
      if (!isTuiAgent(option.agent)) {
        toast(t('agentHistory.handoff.launchFailed', 'Could not start a new thread.'))
        return
      }
      triggerSelection()
      const launched = await launchAgentInExistingWorkspace({
        client: hostClient,
        hostCapabilities: capabilities,
        worktreeId: picked.worktreeId,
        agent: option.agent,
        surface: option.chatOnly ? 'chat' : undefined,
        nativeChatDefault: option.nativeChatDefault,
        prompt: { text: picked.prompt, delivery: 'submit' },
        launchSource: 'mobile'
      })
      const result = promptedAgentLaunchResult(launched, picked.prompt)
      if (result.kind === 'sent' || result.kind === 'prompt-not-sent') {
        // The new agent carries the work on, so this chat no longer continues at the reset.
        const limit = latest.current.nativeChat.nativeChatController.nativeChatUsageLimit
        if (limit?.autoContinue === 'scheduled') {
          void limit.setAutoContinue?.(false)
        }
      }
      switch (result.kind) {
        case 'sent':
          if (result.warning) {
            latest.current.feedback.showToast(result.warning, 3500)
          }
          if (!openLaunchedAgent(result.opens)) {
            latest.current.feedback.showToast(agentStartedMessage(null), 3000)
          }
          return
        case 'prompt-not-sent':
          toast(agentPromptNotSentMessage())
          openLaunchedAgent(result.opens)
          return
        case 'not-started':
        case 'unconfirmed':
          toast(result.message)
          return
        case 'host-update':
          toast(hostUpdateLine)
      }
    },
    [hostUpdateLine, openLaunchedAgent, t, toast]
  )

  const drawer = prepared ? (
    <AgentHistoryHandoffDrawer
      client={client}
      connState={connState}
      hostId={hostId}
      hostCapabilities={hostCapabilities}
      worktreeId={prepared.worktreeId}
      visible={visible}
      sessionTitle={prepared.title}
      contextMode={null}
      onContextModeChange={() => {}}
      onClose={() => setVisible(false)}
      onClosed={() => setPrepared(null)}
      onPick={(option) => void pick(option, prepared)}
    />
  ) : null
  return { open: supported ? open : undefined, drawer }
}
