import type { HandlerGroup } from '../dispatch/handler-group-manifest'

export const MCP_HANDLER_GROUPS: readonly HandlerGroup[] = [
  {
    name: 'mcp-list',
    keys: ['mcp list'],
    load: async () => (await import('./mcp-list.js')).MCP_LIST_HANDLERS
  },
  {
    name: 'mcp',
    keys: ['mcp connect'],
    load: async () => (await import('./mcp-connect.js')).MCP_HANDLERS
  },
  {
    name: 'mcp-serve',
    keys: ['mcp serve'],
    load: async () => (await import('./mcp-serve.js')).MCP_SERVE_HANDLERS
  },
  {
    name: 'mcp-exec',
    keys: ['mcp exec', 'mcp env'],
    load: async () => (await import('./mcp-exec.js')).MCP_EXEC_HANDLERS
  }
]
