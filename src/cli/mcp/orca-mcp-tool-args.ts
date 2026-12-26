// Shared shapes for the `orca mcp serve` tools.
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import * as z from 'zod'
import type { RuntimeClient } from '../runtime/client'

export type OrcaMcpHost = { host: string; name: string }

/** Where each tool call runs: the server's own selection, or a host `list_hosts` named. */
export type OrcaMcpHosts = {
  list(): Promise<OrcaMcpHost[]>
  client(host: string | undefined): Promise<RuntimeClient>
}

export const READ: ToolAnnotations = { readOnlyHint: true, openWorldHint: false }
/** Destructive: a started or messaged agent may edit or delete files under its own approvals. */
export const WRITE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  openWorldHint: false
}

export const hostArg = z
  .string()
  .min(1)
  .optional()
  .describe(
    'The Orca host to ask: a `host` value from list_hosts. Omit it for the host this server was started for.'
  )
export const chatArg = z
  .string()
  .min(1)
  .describe('The chat’s id: `chat` from start_chat or `orcaSessionId` from list_chats.')

export function json(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] }
}
