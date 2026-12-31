// Tool failures as text a calling model can act on: the code, the reason, and what to call next.
import { HOSTS_BEFORE, isMethodMissing } from '#shared/older-versions/hosts-before'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { readableCliErrorMessage } from '../output/cli-error-explanations'
import { RuntimeClientError, RuntimeRpcFailureError } from '../runtime/connection/types'
import { errorMessage } from '#shared/errors/error-message'

const NEXT_STEP: Readonly<Record<string, string>> = {
  runtime_unavailable:
    'Orca is not running on that host, or is restarting. Ask the person to open Orca, then call this tool again.',
  runtime_timeout: 'Orca did not answer in time. Call this tool again.',
  repo_not_found: 'No project has that id. Get ids from list_projects.',
  selector_not_found: 'No workspace matches. Get ids from list_workspaces.',
  selector_ambiguous: 'Pass the exact workspace `id` from list_workspaces.',
  agent_unknown: 'Get chat ids from list_chats.',
  agent_invalid_id: 'Pass `orcaSessionId` from list_chats, or `chat` from start_chat.',
  agent_terminal_unsupported:
    'This is a terminal agent: pass its `terminal` handle from list_chats instead of `chat`.',
  terminal_not_found: 'Get terminal handles from list_chats.',
  terminal_handle_stale: 'Get a current terminal handle from list_chats.',
  incompatible_runtime: 'Ask the person to update Orca on that host.'
}

function nextSteps(data: unknown): string[] {
  const steps =
    data !== null && typeof data === 'object' && 'nextSteps' in data ? data.nextSteps : undefined
  return Array.isArray(steps) ? steps.filter((step) => typeof step === 'string') : []
}

export function mcpErrorText(error: unknown): string {
  if (!(error instanceof RuntimeClientError)) {
    return errorMessage(error)
  }
  // Some hosts lead the message with its own code; say it once.
  const readable = readableCliErrorMessage(error)
  const message = (
    readable.startsWith(error.code) ? readable.slice(error.code.length).replace(/^:/, '') : readable
  ).trim()
  const head = message ? `${error.code}: ${message}` : error.code
  // A host that answered "unavailable" is up but not ready, unlike one that cannot be reached.
  const hint =
    error.code === 'runtime_unavailable' && error instanceof RuntimeRpcFailureError
      ? 'Orca is starting or busy. Wait a few seconds and call this tool again.'
      : isMethodMissing(error, HOSTS_BEFORE.v1_4_327)
        ? NEXT_STEP.incompatible_runtime
        : NEXT_STEP[error.code]
  return [head, ...(hint ? [hint] : []), ...nextSteps(error.data)].join('\n')
}

/** Wraps a tool callback so a thrown error becomes an `isError` result with actionable text. */
export function guarded<A extends unknown[]>(
  handler: (...args: A) => Promise<CallToolResult>
): (...args: A) => Promise<CallToolResult> {
  return async (...args) => {
    try {
      return await handler(...args)
    } catch (error) {
      return { content: [{ type: 'text', text: mcpErrorText(error) }], isError: true }
    }
  }
}
