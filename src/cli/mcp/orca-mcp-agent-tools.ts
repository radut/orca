// The `orca mcp serve` tools that say which agents and models a host can start.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { listEnabledAgents } from '../agents/installed-agents'
import { readAgentModelCatalog } from '../agents/agent-models'
import { parseCliAgent } from '../agents/agent-launch-request'
import { isNativeChatAgent } from '../../shared/agent-launch/permissions/agent-chat-permission-support'
import { getAgentSessionOptionLaunchCatalog } from '../../shared/agent-session/options/agent-session-option-catalog'
import type { RuntimeWorktreeRecord } from '../../shared/worktree/catalog/runtime-worktree-contracts'
import type { RuntimeClient } from '../runtime/client'
import { guarded } from './orca-mcp-errors'
import { hostArg, json, READ, workspaceArg, type OrcaMcpHosts } from './orca-mcp-tool-args'

async function showWorkspace(client: RuntimeClient, workspace: string, signal: AbortSignal) {
  const { result } = await client.call<{ worktree: RuntimeWorktreeRecord }>(
    'worktree.show',
    { worktree: `id:${workspace}`, matchFolderWorkspaces: true },
    { signal }
  )
  return result.worktree
}

export function registerOrcaMcpAgentTools(server: McpServer, hosts: OrcaMcpHosts): void {
  server.registerTool(
    'list_agents',
    {
      title: 'List agents',
      description:
        'List the agents start_chat can start on a host (installed and turned on in Orca), optionally as seen from one workspace. `chat: false` agents start only with start_chat `surface: terminal`; `models: true` agents take a `model` from list_models.',
      inputSchema: { host: hostArg, workspace: workspaceArg.optional() },
      annotations: READ
    },
    guarded(async ({ host, workspace }, { signal }) => {
      const client = await hosts.client(host)
      const worktree = workspace ? await showWorkspace(client, workspace, signal) : undefined
      const { result } = await listEnabledAgents(client, worktree)
      return json({
        agents: result.agents.map((agent) => ({
          ...agent,
          chat: isNativeChatAgent(agent.id),
          models: Boolean(
            getAgentSessionOptionLaunchCatalog(agent.id)?.supportsWorkerLaunchPreferences &&
            isNativeChatAgent(agent.id)
          )
        }))
      })
    })
  )

  server.registerTool(
    'list_models',
    {
      title: 'List an agent’s models',
      description:
        'List the provider models one agent can run on a host, for start_chat’s `model`. It can take a few seconds while the provider lists them.',
      inputSchema: {
        host: hostArg,
        agent: z.string().min(1).describe('An agent `id` from list_agents.'),
        workspace: workspaceArg.optional()
      },
      annotations: READ
    },
    guarded(async ({ host, agent, workspace }) => {
      const client = await hosts.client(host)
      const flags = new Map<string, string | boolean>(
        workspace ? [['worktree', `id:${workspace}`]] : []
      )
      const { result } = await readAgentModelCatalog(
        { flags, client, cwd: process.cwd(), json: true },
        parseCliAgent(agent)
      )
      return json({
        agent: result.agent,
        models: result.models.map((model) => ({
          id: model.id,
          label: model.label,
          ...(model.isDefault ? { default: true } : {})
        }))
      })
    })
  )
}
