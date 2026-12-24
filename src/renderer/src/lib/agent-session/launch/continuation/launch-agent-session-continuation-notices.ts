import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { copyAgentLaunchPrompt } from '../prompt/copy-agent-launch-prompt'
import { useAppStore } from '@/store/index'
import type { LaunchAgentInNewTabResult } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-host-agents'
import { nameForkedStructuredChat } from '@/runtime/native-chat/naming/structured-chat-fork-name'

/** A terminal tab this window opened takes the name; a chat saves it as its own name once created. */
export function nameContinuation(
  result: NonNullable<LaunchAgentInNewTabResult>,
  name: string,
  executionHostId: string | undefined
): void {
  if (result.surface.kind === 'local-terminal') {
    useAppStore
      .getState()
      .setTabCustomTitle(result.surface.tabId, name, { recordInteraction: false })
    return
  }
  void result.structuredSettlement?.then((settled) => {
    if (settled.kind === 'structured' && executionHostId) {
      void nameForkedStructuredChat(executionHostId, settled.sessionId, name)
    }
  })
}

export function notifyDeliveryFailed(agentLabel: string, prompt: string): void {
  toast.error(
    translate(
      'components.agentSessionContinuation.deliveryFailed',
      'The new {{agent}} session started, but its context could not be sent.',
      { agent: agentLabel }
    ),
    copyPromptToastAction(prompt)
  )
}

/** The prompt was written to the PTY but the agent never showed an input-ready composer. */
export function notifyDeliveryUnconfirmed(agentLabel: string, prompt: string): void {
  toast.warning(
    translate(
      'components.agentSessionContinuation.deliveryUnconfirmed',
      'Orca could not confirm {{agent}} received the session context. Check the new session, and paste it yourself if its input is empty.',
      { agent: agentLabel }
    ),
    copyPromptToastAction(prompt)
  )
}

function copyPromptToastAction(prompt: string): {
  action: { label: string; onClick: () => void }
} {
  return {
    action: {
      label: translate('components.agentSessionContinuation.copyPrompt', 'Copy prompt'),
      onClick: () => {
        void copyAgentLaunchPrompt(prompt)
      }
    }
  }
}
