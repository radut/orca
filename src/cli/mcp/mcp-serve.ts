// `orca mcp serve`: Orca as a stdio MCP server, so an outside agent (Claude Code, Codex, Cursor...)
// can find hosts, projects, workspaces and agents, create a workspace, and start, message, read, wait on and stop chats.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import type { CommandHandler } from '../dispatch/dispatch'
import { RuntimeClient } from '../runtime/client'
import { getDefaultUserDataPath } from '../runtime/profile/metadata'
import { readOrcaCliVersion } from '../cli-version'
import { resolveEnvironmentSelectorForStore } from '../hosts/execution-host-flag'
import { LOCAL_HOST_LIST_NAME } from '../hosts/host-selector-alternatives'
import { isLocalEnvironmentSelector, LOCAL_ENVIRONMENT } from '../hosts/local-environment-selector'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store'
import { registerOrcaMcpTools } from './orca-mcp-tools'
import type { OrcaMcpHosts } from './orca-mcp-tool-args'

export function createOrcaMcpServer(
  hosts: OrcaMcpHosts,
  options: { readOnly: boolean; version: string }
): McpServer {
  const server = new McpServer(
    { name: 'orca', version: options.version },
    {
      instructions: options.readOnly
        ? 'Orca runs coding agents in workspaces on this computer and on paired Orca servers. This server only reads: list_chats shows each agent and its state, read_chat what it said, workspace_status its workspace’s changes and pull request.'
        : 'Orca runs coding agents in workspaces on this computer and on paired Orca servers. Usual flow: list_projects, then list_workspaces (or create_workspace), list_agents, start_chat with a prompt, wait_for_chat with its requestId, read_chat for the reply, send_message for the next step, and workspace_status for the changes. Approvals and questions are answered by the person in Orca; list_chats and read_chat show when one is pending.'
    }
  )
  registerOrcaMcpTools(server, hosts, options)
  return server
}

/** Hosts as the CLI's own `--environment` reaches them: the local pairing store, one client each. */
function pairedHosts(own: RuntimeClient): OrcaMcpHosts {
  const clients = new Map<string, RuntimeClient>()
  return {
    list: async () => [
      { host: LOCAL_ENVIRONMENT, name: LOCAL_HOST_LIST_NAME },
      ...(await listEnvironments(getDefaultUserDataPath())).map((environment) => ({
        host: environment.id,
        name: environment.name
      }))
    ],
    client: async (host) => {
      if (host === undefined) {
        return own
      }
      const key = isLocalEnvironmentSelector(host)
        ? LOCAL_ENVIRONMENT
        : (await resolveEnvironmentSelectorForStore(host, async () => [])).selector
      let client = clients.get(key)
      if (!client) {
        // null suppresses the ambient ORCA_PAIRING_CODE / ORCA_ENVIRONMENT, as `--environment` does.
        client = new RuntimeClient(
          undefined,
          undefined,
          null,
          key === LOCAL_ENVIRONMENT ? null : key
        )
        clients.set(key, client)
      }
      return client
    }
  }
}

export const MCP_SERVE_HANDLERS: Record<string, CommandHandler> = {
  'mcp serve': async ({ flags, client }) => {
    const server = createOrcaMcpServer(pairedHosts(client), {
      readOnly: flags.get('read-only') === true,
      version: readOrcaCliVersion() ?? '0.0.0'
    })
    const transport = new StdioServerTransport()
    const closed = new Promise<void>((resolve) => {
      transport.onclose = resolve
      process.stdin.once('end', resolve)
    })
    await server.connect(transport)
    await closed
    await server.close()
  }
}
