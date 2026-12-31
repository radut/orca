import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { translate } from '@/i18n/i18n'
import { AGENT_SESSION_ADD_DIRECTORY_RUNTIME_CAPABILITY } from '#shared/agent-session/capabilities/agent-session-runtime-capabilities'
import type { AgentType } from '#shared/agent-status/contracts/agent-status-types'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'

/** Claude chats only; a paired host must say it answers agentSession.addDirectory. */
export function useNativeChatAddsDirectories(
  target: RuntimeClientTarget,
  agent: AgentType
): boolean {
  const remote =
    useStructuredAgentSessionHostCapabilityState(
      target.kind === 'local' || agent !== 'claude' ? null : target,
      AGENT_SESSION_ADD_DIRECTORY_RUNTIME_CAPABILITY
    ) === 'supported'
  return agent === 'claude' && (target.kind === 'local' || remote)
}

/** `/add-dir <path>`: null once the host added it (the chat shows its note), else the sentence to show. */
export function nativeChatAddDirectory(
  target: RuntimeClientTarget,
  sessionId: string
): (path: string) => Promise<string | null> {
  return async (path) => {
    try {
      const result = await callStructuredAgentSession(target, 'agentSession.addDirectory', {
        sessionId,
        path
      })
      if (result.status === 'refused') {
        return result.error
      }
      return result.status === 'unchanged'
        ? translate(
            'components.native-chat.composer.addDirAlreadyAdded',
            'This chat already has {{directory}}.',
            { directory: result.directory }
          )
        : null
    } catch {
      return translate(
        'components.native-chat.composer.addDirFailed',
        'Could not add the folder. Try again.'
      )
    }
  }
}
