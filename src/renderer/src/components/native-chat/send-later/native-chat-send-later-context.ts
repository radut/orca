import { createContext } from 'react'
import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { AGENT_SESSION_SCHEDULED_SEND_RUNTIME_CAPABILITY } from '../../../../../shared/agent-session/capabilities/agent-session-runtime-capabilities'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { NativeChatStructuredComposerTransport } from '../composer/submit/native-chat-structured-composer-transport'

/** The chat's host holds a message until a set time, so its composer offers Send later. */
export const NativeChatSendLaterContext = createContext(false)

/** Older hosts refuse a send time, so Send later shows only once the host lists it and the chat runs. */
export function useNativeChatSendsLater(
  target: RuntimeClientTarget,
  transport: NativeChatStructuredComposerTransport | null | undefined
): boolean {
  const capability = useStructuredAgentSessionHostCapabilityState(
    target,
    AGENT_SESSION_SCHEDULED_SEND_RUNTIME_CAPABILITY
  )
  return capability === 'supported' && Boolean(transport) && !transport?.sessionPending
}
