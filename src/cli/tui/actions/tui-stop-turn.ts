// Stop: a chat cancels its running turn the way the phone's Stop does; a terminal agent gets the
// Escape key its own UI uses to interrupt.
import { randomUUID } from 'node:crypto'
import type { RuntimeClient } from '../../runtime/client'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '#shared/agent-session/lifecycle/operations/structured-agent-session-mutation'

export async function stopChatTurn(client: RuntimeClient, sessionId: string): Promise<string> {
  // The fence comes from the chat's own latest page; current hosts no longer check it.
  const page = await client.call('agentSession.history', {
    sessionId,
    direction: 'tail',
    limit: 1
  })
  const fence = page.result.ok ? page.result.page.fence : undefined
  const fields = {}
  const response = await client.call('agentSession.cancel', {
    envelope: {
      sessionId,
      clientOperationId: createStructuredAgentSessionOperationId(randomUUID),
      expectedRuntimeFence: typeof fence === 'number' && fence > 0 ? fence : 1,
      payloadFingerprint: structuredAgentSessionPayloadFingerprint({
        method: 'agentSession.cancel',
        sessionId,
        fields
      })
    },
    ...fields
  })
  const result = response.result
  if (!result.ok) {
    throw new Error(result.refusal.message ?? 'Orca refused to stop this chat.')
  }
  return result.value.cancelled ? 'Stopped the running turn.' : 'Nothing was running.'
}

export async function stopTerminalAgent(client: RuntimeClient, handle: string): Promise<string> {
  await client.call('terminal.send', {
    terminal: handle,
    text: '\x1b',
    enter: false,
    interrupt: false,
    client: { id: 'orca-cli', type: 'desktop' }
  })
  return 'Sent Escape to the agent.'
}
