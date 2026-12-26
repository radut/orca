// `orca mcp serve`: Orca as a stdio MCP server, so an outside agent (Claude Code, Codex, Cursor...)
// can list hosts, projects and workspaces and start, message, read, wait on and stop chats.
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
      instructions:
        'Orca runs coding agents in workspaces on this computer and on paired Orca servers. Find a workspace with list_projects and list_workspaces, start an agent there with start_chat, then use send_message, wait_for_chat and read_chat to follow it.'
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
