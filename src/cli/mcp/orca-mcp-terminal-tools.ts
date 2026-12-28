// Terminal agents for `orca mcp serve`: found through `agent.list`, read, messaged and waited on by
// their terminal handle. Only a terminal an agent runs in is reachable here, never a plain shell.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import * as z from 'zod'
import { callAgentMethod } from '../agents/agent-conversations'
import { sendTerminalInput } from '../terminals/terminal-send'
import type { RuntimeClient } from '../runtime/client'
import { RuntimeClientError } from '../runtime/connection/types'
import type {
  AgentConversationRow,
  AgentListResult
} from '../../shared/agent-conversations/agent-conversation-contracts'
import type {
  RuntimeTerminalListResultWithoutPreview,
  RuntimeTerminalRead,
  RuntimeTerminalShow,
  RuntimeTerminalWait
} from '../../shared/terminal/runtime/runtime-terminal-contracts'
import { guarded } from './orca-mcp-errors'
import { hostArg, json, READ, terminalArg, type OrcaMcpHosts } from './orca-mcp-tool-args'

const TERMINAL_LIST_LIMIT = 1000
const TERMINAL_READ_DEFAULT_LINES = 200

/** Each terminal agent row's terminal handle, by its pane key. */
export async function terminalHandlesByPane(
  client: RuntimeClient,
  rows: readonly AgentConversationRow[]
): Promise<Map<string, string>> {
  if (!rows.some((row) => row.kind === 'terminal')) {
    return new Map()
  }
  const { result } = await client.call<RuntimeTerminalListResultWithoutPreview>('terminal.list', {
    limit: TERMINAL_LIST_LIMIT,
    includePreview: false,
    includeVisualLayouts: false
  })
  return new Map(result.terminals.map((t) => [`${t.tabId}:${t.leafId}`, t.handle]))
}

/** The terminal agent a handle names; refuses a terminal no agent runs in. */
async function requireTerminalAgent(client: RuntimeClient, terminal: string, signal?: AbortSignal) {
  const shown = await client.call<{ terminal: RuntimeTerminalShow }>(
    'terminal.show',
    { terminal },
    { signal }
  )
  const { tabId, leafId, handle } = shown.result.terminal
  const { result } = await callAgentMethod<AgentListResult>(client, 'agent.list', {
    worktreeId: shown.result.terminal.worktreeId
  })
  const row = result.agents.find(
    (agent) => agent.kind === 'terminal' && agent.paneKey === `${tabId}:${leafId}`
  )
  if (!row) {
    throw new RuntimeClientError(
      'terminal_not_agent',
      `No agent runs in terminal ${terminal}. Only terminal agents from list_chats can be read, messaged or waited on here.`
    )
  }
  return { handle, row }
}

export async function sendToTerminalAgent(client: RuntimeClient, terminal: string, text: string) {
  const { handle } = await requireTerminalAgent(client, terminal)
  const { result } = await sendTerminalInput(client, {
    terminal: handle,
    text,
    enter: true,
    interrupt: false
  })
  const { send } = result
  const warnings = 'warnings' in result ? result.warnings : undefined
  if (!send.accepted) {
    throw new RuntimeClientError(
      'terminal_send_refused',
      `The terminal agent did not take the message (${send.refusedReason ?? 'refused'}). Nothing was sent.`
    )
  }
  return json({
    terminal: send.handle,
    delivery: send.prompt?.stages.at(-1) ?? 'input_accepted',
    ...(warnings?.length ? { warnings } : {})
  })
}

/** Waits until a terminal agent's screen settles: its turn ended or it is asking something. */
export async function waitForTerminalAgent(
  client: RuntimeClient,
  terminal: string,
  timeoutMs: number,
  signal: AbortSignal
) {
  const { handle } = await requireTerminalAgent(client, terminal, signal)
  const { result } = await client.call<{ wait: RuntimeTerminalWait }>(
    'terminal.wait',
    { terminal: handle, for: 'tui-idle', timeoutMs },
    { timeoutMs: timeoutMs + 5000, signal }
  )
  const { wait } = result
  return json({
    terminal: wait.handle,
    status: wait.satisfied
      ? 'idle'
      : wait.status === 'exited'
        ? 'exited'
        : wait.blockedReason
          ? 'blocked'
          : 'timed_out',
    ...(wait.blockedReason ? { blockedOn: wait.blockedReason } : {}),
    ...(wait.exitCode !== null ? { exitCode: wait.exitCode } : {})
  })
}

export function registerOrcaMcpTerminalReadTool(server: McpServer, hosts: OrcaMcpHosts): void {
  server.registerTool(
    'read_terminal',
    {
      title: 'Read a terminal agent',
      description:
        'Read what a terminal agent shows: its current screen, or with `screen: false` its recent output, paged back with `cursor`. For a terminal agent with an `orcaSessionId`, read_chat gives its transcript instead.',
      inputSchema: {
        host: hostArg,
        terminal: terminalArg,
        screen: z.boolean().optional().describe('The current screen (default), or recent output.'),
        cursor: z
          .string()
          .regex(/^\d+$/)
          .optional()
          .describe('With `screen: false`: a `nextCursor` from an earlier read.'),
        limit: z.number().int().positive().max(1000).optional().describe('Most lines.')
      },
      annotations: READ
    },
    guarded(async ({ host, terminal, screen, cursor, limit }, { signal }) => {
      const client = await hosts.client(host)
      const { handle } = await requireTerminalAgent(client, terminal, signal)
      const asScreen = screen !== false && cursor === undefined
      const { result } = await client.call<{ terminal: RuntimeTerminalRead }>(
        'terminal.read',
        {
          terminal: handle,
          ...(asScreen ? { screen: true } : {}),
          ...(cursor !== undefined ? { cursor: Number(cursor) } : {}),
          limit: limit ?? TERMINAL_READ_DEFAULT_LINES
        },
        { signal }
      )
      const read = result.terminal
      return json({
        terminal: read.handle,
        status: read.status,
        source: read.source ?? 'stream',
        text: read.tail.join('\n'),
        truncated: read.truncated,
        nextCursor: read.nextCursor,
        ...(read.draft ? { draft: read.draft } : {})
      })
    })
  )
}
