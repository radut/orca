import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
// The tools `orca mcp serve` offers outside agents: each is one `orca` verb's runtime call.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { callAgentMethod } from '../agents/agent-conversations'
import { AGENT_WAIT_CLIENT_GRACE_MS, agentMethodMissing } from '../agents/agent-send-wait'
import { normalizeAgentReference } from '../tab-reference/copied-tab-reference'
import { RuntimeClientError } from '../runtime/connection/types'
import { AGENT_READ_MAX_LIMIT } from '#shared/agent-conversations/agent-conversation-contracts'
import { AGENT_STATUS_STATES } from '#shared/agent-status/contracts/agent-status-types'
import { guarded } from './orca-mcp-errors'
import {
  chatArg,
  cut,
  hostArg,
  json,
  READ,
  terminalArg,
  workspaceArg,
  type OrcaMcpHosts
} from './orca-mcp-tool-args'
import { registerOrcaMcpChatWriteTools } from './orca-mcp-chat-write-tools'
import { registerOrcaMcpAgentTools } from './orca-mcp-agent-tools'
import {
  registerOrcaMcpTerminalReadTool,
  terminalHandlesByPane,
  waitForTerminalAgent
} from './orca-mcp-terminal-tools'
import {
  registerOrcaMcpCreateWorkspaceTool,
  registerOrcaMcpWorkspaceStatusTool,
  shortBranch
} from './orca-mcp-workspace-tools'

export const ORCA_MCP_WAIT_MAX_SECONDS = 300
// Under the 60 s many clients allow a tool call, so a default wait answers `timed_out` itself.
const WAIT_DEFAULT_SECONDS = 30
const WORKSPACE_LIST_DEFAULT_LIMIT = 100
const CHAT_LIST_DEFAULT_LIMIT = 50
const LAST_REPLY_MAX_CHARS = 500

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
    guarded(async () => json({ hosts: await hosts.list() }))
  )

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'List the projects (git repositories and folders) added to Orca on a host. Only `git` projects take create_workspace.',
      inputSchema: { host: hostArg },
      annotations: READ
    },
    guarded(async ({ host }, { signal }) => {
      const client = await hosts.client(host)
      const { result } = await client.call<
        Extract<RpcResultByMethod['repo.list'], { repos: unknown }>
      >('repo.list', {}, { signal })
      return json({
        projects: result.repos.map((repo) => ({
          id: repo.id,
          name: repo.displayName,
          path: repo.path,
          kind: repo.kind ?? 'git'
        }))
      })
    })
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
    guarded(async ({ host, project, limit }, { signal }) => {
      const client = await hosts.client(host)
      const { result } = await client.call(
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
          branch: shortBranch(worktree.branch)
        })),
        truncated: result.truncated
      })
    })
  )

  server.registerTool(
    'list_chats',
    {
      title: 'List chats',
      description:
        'List the agents in a host’s workspaces, newest first, with their state and last reply. `blocked` and `waiting` mean it waits for a person in Orca (an approval or a question; read_chat shows it under `pending`). A terminal agent has a `terminal` handle for send_message, wait_for_chat and read_terminal.',
      inputSchema: {
        host: hostArg,
        workspace: workspaceArg.optional(),
        state: z.enum(AGENT_STATUS_STATES).optional(),
        limit: z.number().int().positive().max(500).optional()
      },
      annotations: READ
    },
    guarded(async ({ host, workspace, state, limit }) => {
      const client = await hosts.client(host)
      const { result } = await callAgentMethod(client, 'agent.list', {
        ...(workspace ? { worktreeId: workspace } : {}),
        ...(state ? { state } : {})
      })
      const max = limit ?? CHAT_LIST_DEFAULT_LIMIT
      const rows = [...result.agents].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, max)
      // A terminal agent's handle is a nicety; the list still answers without it.
      const handles = await terminalHandlesByPane(client, rows).catch(() => new Map())
      return json({
        chats: rows.map(({ paneKey, lastAssistantMessage, ...row }) => ({
          ...row,
          ...(handles.has(paneKey) ? { terminal: handles.get(paneKey) } : {}),
          lastAssistantMessage: cut(lastAssistantMessage, LAST_REPLY_MAX_CHARS)
        })),
        truncated: result.truncated || result.agents.length > max
      })
    })
  )

  server.registerTool(
    'read_chat',
    {
      title: 'Read a chat',
      description:
        'Read a chat’s newest messages and the state of its latest turn (`working` means a reply may still be coming). `pending` lists approvals and questions waiting for the person in Orca; answer them there, not here.',
      inputSchema: {
        host: hostArg,
        chat: chatArg,
        limit: z.number().int().positive().max(AGENT_READ_MAX_LIMIT).optional()
      },
      annotations: READ
    },
    guarded(async ({ host, chat, limit }) => {
      const client = await hosts.client(host)
      const { result } = await callAgentMethod(client, 'agent.read', {
        id: normalizeAgentReference(chat),
        ...(limit ? { limit } : {})
      })
      const pending = result.entries.flatMap((entry) =>
        (entry.kind === 'approval' || entry.kind === 'question') && entry.pending
          ? [{ kind: entry.kind, text: entry.text }]
          : []
      )
      return json({ ...result, ...(pending.length ? { pending } : {}) })
    })
  )

  server.registerTool(
    'wait_for_chat',
    {
      title: 'Wait for a chat’s reply',
      description: `Wait until the turn that took a message ends: pass the \`requestId\` start_chat or send_message returned, or a terminal agent's \`terminal\`. Waits ${WAIT_DEFAULT_SECONDS} seconds by default and at most ${ORCA_MCP_WAIT_MAX_SECONDS}; keep it under your client's tool timeout. \`done\` with outcome \`success\` means it answered; read it with read_chat. \`timed_out\` means call it again (\`blockedOn\` says it waits for a person in Orca). \`refused\`, \`fenced\` or \`unproven\` mean the message never ran or cannot be tracked; read_chat shows why.`,
      inputSchema: {
        host: hostArg,
        requestId: z
          .string()
          .min(1)
          .optional()
          .describe('The `requestId` start_chat or send_message returned.'),
        terminal: terminalArg.optional(),
        timeoutSeconds: z.number().int().positive().max(ORCA_MCP_WAIT_MAX_SECONDS).optional()
      },
      annotations: READ
    },
    guarded(async ({ host, requestId, terminal, timeoutSeconds }, { signal }) => {
      const waitOn =
        requestId && !terminal
          ? { kind: 'request' as const, requestId }
          : terminal && !requestId
            ? { kind: 'terminal' as const, terminal }
            : null
      if (!waitOn) {
        throw new RuntimeClientError('invalid_argument', 'Pass either `requestId` or `terminal`.')
      }
      const client = await hosts.client(host)
      const timeoutMs = (timeoutSeconds ?? WAIT_DEFAULT_SECONDS) * 1000
      if (waitOn.kind === 'terminal') {
        return waitForTerminalAgent(client, waitOn.terminal, timeoutMs, signal)
      }
      const { result } = await client
        .call(
          'agent.wait',
          { requestId: waitOn.requestId, timeoutMs },
          { timeoutMs: timeoutMs + AGENT_WAIT_CLIENT_GRACE_MS, signal }
        )
        .catch((error: unknown) => {
          throw agentMethodMissing(error, client, 'wait', '')
        })
      return json(result)
    })
  )

  registerOrcaMcpAgentTools(server, hosts)
  registerOrcaMcpWorkspaceStatusTool(server, hosts)
  registerOrcaMcpTerminalReadTool(server, hosts)
  if (!options.readOnly) {
    registerOrcaMcpCreateWorkspaceTool(server, hosts)
    registerOrcaMcpChatWriteTools(server, hosts)
  }
}
