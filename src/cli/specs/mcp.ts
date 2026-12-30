import { CLI_GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

export const MCP_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['mcp', 'list'],
    summary: 'List the MCP servers configured in Orca on the selected host',
    rootHelp: { section: 'MCP servers' },
    usage: 'orca mcp list [--json]',
    allowedFlags: [...CLI_GLOBAL_FLAGS],
    notes: [
      'JSON includes server IDs, names, transport, source plugin keys, agent exclusions and counts of explicit workspace assignments.'
    ],
    examples: ['orca mcp list --json']
  },
  {
    path: ['mcp', 'serve'],
    summary: 'Run Orca as a stdio MCP server for outside agents and apps',
    rootHelp: {
      section: 'MCP servers',
      summary: 'Run Orca as an MCP server for outside agents and apps'
    },
    usage: 'orca mcp serve [--read-only] [--environment <host>]',
    allowedFlags: [...CLI_GLOBAL_FLAGS, 'read-only'],
    booleanFlags: ['read-only'],
    notes: [
      'Add it to an MCP client as a command: `claude mcp add orca -- orca mcp serve`, `codex mcp add orca -- orca mcp serve`, or `{ "command": "orca", "args": ["mcp", "serve"] }` in Cursor and others.',
      'Tools: list_hosts, list_projects, list_workspaces, list_agents, list_models, list_chats, read_chat, read_terminal, wait_for_chat and workspace_status read; create_workspace, start_chat, send_message and stop_chat change things and are marked so clients ask first. --read-only offers only the reading tools.',
      'Each tool takes an optional host from list_hosts, so chats on paired Orca servers work too; --environment picks the host used when a call names none.',
      'A started chat runs with your Orca settings for that agent, and its approvals and questions show in Orca and on paired phones; the tools report them but never answer them.'
    ],
    examples: ['orca mcp serve', 'orca mcp serve --read-only']
  },
  {
    path: ['mcp', 'connect'],
    summary: "Run one of this host's MCP servers over stdio for an agent's own MCP config",
    usage: 'orca mcp connect <id> --agent <agent> [--workspace <id> | --outside-workspace]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'id', 'agent', 'workspace', 'outside-workspace'],
    booleanFlags: ['outside-workspace'],
    positionalArgs: ['id'],
    // Orca writes it into Grok's, Cursor's and Droid's MCP files; nobody types it.
    hidden: true
  },
  {
    path: ['mcp', 'exec'],
    summary: "Start one of this host's command MCP servers with its saved environment",
    usage: 'orca mcp exec <id> --agent <agent> [--workspace <id> | --outside-workspace]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'id', 'agent', 'workspace', 'outside-workspace'],
    booleanFlags: ['outside-workspace'],
    positionalArgs: ['id'],
    // Orca writes it into an agent terminal's MCP config for a server with saved env; nobody types it.
    hidden: true
  },
  {
    path: ['mcp', 'env'],
    summary: "Print a command MCP server's saved environment for a WSL terminal's wrapper",
    usage: 'orca mcp env <id> --agent <agent> [--workspace <id> | --outside-workspace]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'id', 'agent', 'workspace', 'outside-workspace'],
    booleanFlags: ['outside-workspace'],
    positionalArgs: ['id'],
    // Orca's WSL wrapper reads its NUL-separated output from a pipe; nobody types it.
    hidden: true
  }
]
