// The `orca mcp serve` tools that change things: start, message and stop chats.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { RuntimeClientError } from '../runtime/connection/types'
import { agentSendError } from '../agents/agent-send-wait'
import { callAgentStop } from '../agents/agent-stop'
import {
  callAgentLaunch,
  getAgentLaunchCapabilities,
  parseCliAgent,
  readCliAgentLaunch
} from '../agents/agent-launch-request'
import { normalizeAgentReference } from '../tab-reference/copied-tab-reference'
import type { AgentSendResult } from '../../shared/agent-conversations/agent-conversation-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../shared/agent-session/identity/orca-session-address-prefix'
import { chatArg, hostArg, json, WRITE, type OrcaMcpHosts } from './orca-mcp-tool-args'

export function registerOrcaMcpChatWriteTools(server: McpServer, hosts: OrcaMcpHosts): void {
  server.registerTool(
    'start_chat',
    {
      title: 'Start a chat',
      description:
        'Start an agent as a chat in a workspace, in the background, with an optional first prompt. It runs with your Orca settings for that agent, and its approvals show in Orca.',
      inputSchema: {
        host: hostArg,
        workspace: z.string().min(1).describe('A workspace `id` from list_workspaces.'),
        agent: z.string().min(1).describe('The agent to start, such as `claude` or `codex`.'),
        prompt: z.string().min(1).optional(),
        model: z.string().min(1).optional().describe('A provider model id for this agent.')
      },
      annotations: WRITE
    },
    async ({ host, workspace, agent, prompt, model }) => {
      const client = await hosts.client(host)
      const flags = new Map<string, string | boolean>([['surface', 'chat']])
      if (prompt) {
        flags.set('prompt', prompt)
      }
      if (model) {
        flags.set('model', model)
      }
      const launch = readCliAgentLaunch(flags, parseCliAgent(agent), { createsWorktree: false })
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
      return json({
        chat:
          outcome.kind === 'structured'
            ? `${ORCA_SESSION_ADDRESS_PREFIX}${outcome.sessionId}`
            : null,
        workspace: result.worktreeId,
        why: result.receipt.detail,
        ...(result.prompt ? { prompt: result.prompt.outcome } : {}),
        ...(result.warning ? { warning: result.warning } : {})
      })
    }
  )

  server.registerTool(
    'send_message',
    {
      title: 'Send a message to a chat',
      description:
        'Send a message to a chat, as a person typing it. A busy chat queues it behind its current turn; `now` steers the running turn instead. Follow it with wait_for_chat.',
      inputSchema: {
        host: hostArg,
        chat: chatArg,
        text: z.string().min(1),
        now: z.boolean().optional()
      },
      annotations: WRITE
    },
    async ({ host, chat, text, now }) => {
      const client = await hosts.client(host)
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
      return json({
        requestId: result.receipt.requestId,
        chat: `${ORCA_SESSION_ADDRESS_PREFIX}${result.receipt.orcaSessionId}`,
        delivery: result.receipt.delivery
      })
    }
  )

  server.registerTool(
    'stop_chat',
    {
      title: 'Stop a chat',
      description: 'Stop a chat’s running turn, as its Stop button does.',
      inputSchema: { host: hostArg, chat: chatArg },
      annotations: { ...WRITE, idempotentHint: true }
    },
    async ({ host, chat }, { signal }) => {
      const client = await hosts.client(host)
      const { result } = await callAgentStop(client, chat, signal)
      if (result.status === 'refused') {
        throw new RuntimeClientError(result.code, `${result.message} Nothing was stopped.`)
      }
      return json(result)
    }
  )
}
