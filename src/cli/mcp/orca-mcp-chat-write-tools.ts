// The `orca mcp serve` tools that change things: start, message and stop chats.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { RuntimeClientError } from '../runtime/connection/types'
import type { RuntimeClient } from '../runtime/client'
import { agentSendError } from '../agents/agent-send-wait'
import { callAgentStop } from '../agents/agent-stop'
import {
  callAgentLaunch,
  getAgentLaunchCapabilities,
  parseCliAgent,
  readCliAgentLaunch
} from '../agents/agent-launch-request'
import { normalizeAgentReference } from '../tab-reference/copied-tab-reference'
import { isNativeChatAgent } from '../../shared/agent-launch/permissions/agent-chat-permission-support'
import type { AgentSendResult } from '../../shared/agent-conversations/agent-conversation-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../shared/agent-session/identity/orca-session-address-prefix'
import { guarded, mcpErrorText } from './orca-mcp-errors'
import { sendToTerminalAgent } from './orca-mcp-terminal-tools'
import {
  chatArg,
  hostArg,
  json,
  terminalArg,
  workspaceArg,
  WRITE,
  type OrcaMcpHosts
} from './orca-mcp-tool-args'

async function sendToChat(client: RuntimeClient, chat: string, text: string, now?: boolean) {
  const { result } = await client
    .call<AgentSendResult>('agent.send', {
      id: normalizeAgentReference(chat),
      text,
      ...(now ? { now: true } : {})
    })
    .catch((error: unknown) => {
      throw agentSendError(error, client, false)
    })
  if (result.status === 'refused') {
    throw new RuntimeClientError(result.code, `${result.message} Nothing was sent.`)
  }
  return {
    requestId: result.receipt.requestId,
    chat: `${ORCA_SESSION_ADDRESS_PREFIX}${result.receipt.orcaSessionId}`,
    delivery: result.receipt.delivery
  }
}

export function registerOrcaMcpChatWriteTools(server: McpServer, hosts: OrcaMcpHosts): void {
  server.registerTool(
    'start_chat',
    {
      title: 'Start a chat',
      description:
        'Start an agent as a chat in a workspace, in the background, with an optional first prompt; pick the agent with list_agents. With a prompt a chat returns a `requestId` for wait_for_chat; a terminal agent returns its `terminal`, and its prompt can take up to a minute while the agent gets ready. It runs with your Orca settings for that agent, and its approvals show in Orca.',
      inputSchema: {
        host: hostArg,
        workspace: workspaceArg,
        agent: z.string().min(1).describe('An agent `id` from list_agents, such as `claude`.'),
        prompt: z.string().min(1).optional(),
        model: z.string().min(1).optional().describe('A model `id` from list_models.'),
        surface: z
          .enum(['chat', 'terminal'])
          .optional()
          .describe('`terminal` for an agent list_agents marks `chat: false`; default `chat`.')
      },
      annotations: WRITE
    },
    guarded(async ({ host, workspace, agent, prompt, model, surface }) => {
      const client = await hosts.client(host)
      const tuiAgent = parseCliAgent(agent)
      const asChat = surface !== 'terminal'
      // A chat takes its first prompt as a message, so the reply can be waited on like any other.
      const promptAsMessage = prompt !== undefined && asChat && isNativeChatAgent(tuiAgent)
      const flags = new Map<string, string | boolean>([['surface', asChat ? 'chat' : 'terminal']])
      if (prompt && !promptAsMessage) {
        flags.set('prompt', prompt)
      }
      if (model) {
        flags.set('model', model)
      }
      const launch = readCliAgentLaunch(flags, tuiAgent, { createsWorktree: false })
      const capabilities = await getAgentLaunchCapabilities(client)
      if (!capabilities) {
        throw new RuntimeClientError(
          'incompatible_runtime',
          'This Orca host cannot start agents from outside Orca. Update Orca on that host.'
        )
      }
      const { result } = await callAgentLaunch(
        client,
        launch,
        { target: { kind: 'existing', worktree: `id:${workspace}` }, presentation: 'background' },
        capabilities
      )
      const { outcome } = result
      const chat =
        outcome.kind === 'structured' ? `${ORCA_SESSION_ADDRESS_PREFIX}${outcome.sessionId}` : null
      let first: Record<string, unknown> = result.prompt ? { prompt: result.prompt.outcome } : {}
      if (promptAsMessage && chat) {
        // The chat already runs, so a refused prompt is reported, never thrown away with it.
        first = await sendToChat(client, chat, prompt).then(
          ({ requestId, delivery }) => ({ requestId, prompt: delivery }),
          (error: unknown) => ({ prompt: 'not_sent', promptError: mcpErrorText(error) })
        )
      } else if (promptAsMessage) {
        first = {
          prompt: 'not_sent',
          promptError:
            'Orca started a terminal agent instead of a chat. Send the prompt with send_message to its `terminal` once wait_for_chat says it is idle.'
        }
      }
      return json({
        chat,
        ...(outcome.kind === 'terminal' ? { terminal: outcome.handle } : {}),
        workspace: result.worktreeId,
        why: result.receipt.detail,
        ...first,
        ...(result.warning ? { warning: result.warning } : {})
      })
    })
  )

  server.registerTool(
    'send_message',
    {
      title: 'Send a message to a chat',
      description:
        'Send a message to a chat, or to a terminal agent by its `terminal`, as a person typing it. A busy chat queues it behind its current turn; `now` steers the running turn instead. Follow it with wait_for_chat.',
      inputSchema: {
        host: hostArg,
        chat: chatArg.optional(),
        terminal: terminalArg.optional(),
        text: z.string().min(1),
        now: z.boolean().optional().describe('Chats only: steer the running turn.')
      },
      annotations: WRITE
    },
    guarded(async ({ host, chat, terminal, text, now }) => {
      if (!chat === !terminal) {
        throw new RuntimeClientError('invalid_argument', 'Pass either `chat` or `terminal`.')
      }
      const client = await hosts.client(host)
      return terminal
        ? sendToTerminalAgent(client, terminal, text)
        : json(await sendToChat(client, chat ?? '', text, now))
    })
  )

  server.registerTool(
    'stop_chat',
    {
      title: 'Stop a chat',
      description: 'Stop a chat’s running turn, as its Stop button does.',
      inputSchema: { host: hostArg, chat: chatArg },
      annotations: { ...WRITE, idempotentHint: true }
    },
    guarded(async ({ host, chat }, { signal }) => {
      const client = await hosts.client(host)
      const { result } = await callAgentStop(client, chat, signal)
      if (result.status === 'refused') {
        throw new RuntimeClientError(result.code, `${result.message} Nothing was stopped.`)
      }
      return json(result)
    })
  )
}
