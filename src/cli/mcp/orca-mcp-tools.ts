// The tools `orca mcp serve` offers outside agents: each is one `orca` verb's runtime call.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { callAgentMethod } from '../agents/agent-conversations'
import { AGENT_WAIT_CLIENT_GRACE_MS, agentMethodMissing } from '../agents/agent-send-wait'
import { normalizeAgentReference } from '../tab-reference/copied-tab-reference'
import {
  AGENT_READ_MAX_LIMIT,
  type AgentListResult,
  type AgentReadResult,
  type AgentWaitResult
} from '../../shared/agent-conversations/agent-conversation-contracts'
import { AGENT_STATUS_STATES } from '../../shared/agent-status/contracts/agent-status-types'
import type {
  RuntimeRepoList,
  RuntimeWorktreeListResult
} from '../../shared/worktree/catalog/runtime-worktree-contracts'
import { chatArg, hostArg, json, READ, type OrcaMcpHosts } from './orca-mcp-tool-args'
import { registerOrcaMcpChatWriteTools } from './orca-mcp-chat-write-tools'

export const ORCA_MCP_WAIT_MAX_SECONDS = 300
// Under the 60 s many clients allow a tool call, so a default wait answers `timed_out` itself.
const WAIT_DEFAULT_SECONDS = 30
const WORKSPACE_LIST_DEFAULT_LIMIT = 100

export function registerOrcaMcpTools(
  server: McpServer,
  hosts: OrcaMcpHosts,
  options: { readOnly: boolean }
): void {
  server.registerTool(
    'list_hosts',
    {
      title: 'List Orca hosts',
      description:
        'List the Orca hosts this computer can reach: this machine and each paired Orca server. Pass a `host` to the other tools to work there.',
      annotations: READ
    },
    async () => json({ hosts: await hosts.list() })
  )

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description: 'List the projects (repositories and folders) added to Orca on a host.',
      inputSchema: { host: hostArg },
      annotations: READ
    },
    async ({ host }, { signal }) => {
      const client = await hosts.client(host)
      const { result } = await client.call<RuntimeRepoList>('repo.list', {}, { signal })
      return json({
        projects: result.repos.map((repo) => ({
          id: repo.id,
          name: repo.displayName,
          path: repo.path,
          kind: repo.kind ?? 'git'
        }))
      })
    }
  )

  server.registerTool(
    'list_workspaces',
    {
      title: 'List workspaces',
      description:
        'List the workspaces (worktrees and folders) on a host, optionally for one project. A chat starts in a workspace.',
      inputSchema: {
        host: hostArg,
        project: z.string().min(1).optional().describe('A project `id` from list_projects.'),
        limit: z.number().int().positive().max(1000).optional()
      },
      annotations: READ
    },
    async ({ host, project, limit }, { signal }) => {
      const client = await hosts.client(host)
      const { result } = await client.call<RuntimeWorktreeListResult>(
        'worktree.list',
        {
          ...(project ? { repo: `id:${project}` } : {}),
          limit: limit ?? WORKSPACE_LIST_DEFAULT_LIMIT
        },
        { signal }
      )
      return json({
        workspaces: result.worktrees.map((worktree) => ({
          id: worktree.id,
          name: worktree.displayName,
          projectId: worktree.repoId,
          path: worktree.path,
          branch: worktree.branch || null
        })),
        truncated: result.truncated
      })
    }
  )

  server.registerTool(
    'list_chats',
    {
      title: 'List chats',
      description:
        'List the agents in a host’s workspaces with their state (working, blocked, waiting, done) and last reply.',
      inputSchema: {
        host: hostArg,
        workspace: z.string().min(1).optional().describe('A workspace `id` from list_workspaces.'),
        state: z.enum(AGENT_STATUS_STATES).optional()
      },
      annotations: READ
    },
    async ({ host, workspace, state }) => {
      const client = await hosts.client(host)
      const { result } = await callAgentMethod<AgentListResult>(client, 'agent.list', {
        ...(workspace ? { worktreeId: workspace } : {}),
        ...(state ? { state } : {})
      })
      return json({ chats: result.agents, truncated: result.truncated })
    }
  )

  server.registerTool(
    'read_chat',
    {
      title: 'Read a chat',
      description:
        'Read a chat’s newest messages and the state of its latest turn (`working` means a reply may still be coming).',
      inputSchema: {
        host: hostArg,
        chat: chatArg,
        limit: z.number().int().positive().max(AGENT_READ_MAX_LIMIT).optional()
      },
      annotations: READ
    },
    async ({ host, chat, limit }) => {
      const client = await hosts.client(host)
      const { result } = await callAgentMethod<AgentReadResult>(client, 'agent.read', {
        id: normalizeAgentReference(chat),
        ...(limit ? { limit } : {})
      })
      return json(result)
    }
  )

  server.registerTool(
    'wait_for_chat',
    {
      title: 'Wait for a chat’s reply',
      description: `Wait until the turn that took a send_message message ends, ${WAIT_DEFAULT_SECONDS} seconds by default and at most ${ORCA_MCP_WAIT_MAX_SECONDS}; keep it under your client's tool timeout. \`done\` with outcome \`success\` means it answered; read it with read_chat. \`timed_out\` means call it again to keep waiting.`,
      inputSchema: {
        host: hostArg,
        requestId: z.string().min(1).describe('The `requestId` send_message returned.'),
        timeoutSeconds: z.number().int().positive().max(ORCA_MCP_WAIT_MAX_SECONDS).optional()
      },
      annotations: READ
    },
    async ({ host, requestId, timeoutSeconds }, { signal }) => {
      const client = await hosts.client(host)
      const timeoutMs = (timeoutSeconds ?? WAIT_DEFAULT_SECONDS) * 1000
      const { result } = await client
        .call<AgentWaitResult>(
          'agent.wait',
          { requestId, timeoutMs },
          { timeoutMs: timeoutMs + AGENT_WAIT_CLIENT_GRACE_MS, signal }
        )
        .catch((error: unknown) => {
          throw agentMethodMissing(error, client, 'wait', '')
        })
      return json(result)
    }
  )

  if (!options.readOnly) {
    registerOrcaMcpChatWriteTools(server, hosts)
  }
}
