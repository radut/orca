import type { RuntimeTerminalRead } from '../../shared/terminal/runtime/runtime-terminal-contracts'
import { quoteCliCommandArgument } from '../arguments/shell-command-quote'
import { resolveInvokedCliCommand } from '../orchestration/recovery/runtime-compatibility'

/** How the caller reached this page, so the continuation repeats the same read. */
export type TerminalReadInvocation = {
  terminal?: string
  limit?: number
  serverFlag?: string
}

/** The read this page answered, so its cursor is paged on the same terminal and host. */
function formatTerminalReadCommand(invocation: TerminalReadInvocation, limit?: number): string {
  return [
    resolveInvokedCliCommand(),
    'terminal',
    'read',
    ...(invocation.terminal === undefined
      ? []
      : [`--terminal ${quoteCliCommandArgument(invocation.terminal)}`]),
    ...(limit === undefined ? [] : [`--limit ${limit}`]),
    ...(invocation.serverFlag === undefined ? [] : [invocation.serverFlag])
  ].join(' ')
}

export function formatTerminalReadLimitedWarning(
  terminal: RuntimeTerminalRead,
  invocation: TerminalReadInvocation
): string | null {
  if (!terminal.limited) {
    return null
  }
  if (
    typeof terminal.nextCursor === 'string' &&
    typeof terminal.latestCursor === 'string' &&
    terminal.nextCursor !== terminal.latestCursor
  ) {
    const command = formatTerminalReadCommand(invocation, invocation.limit)
    return `warning: output limited; continue with ${command} --cursor ${quoteCliCommandArgument(terminal.nextCursor)}`
  }
  if (
    typeof terminal.oldestCursor === 'string' &&
    typeof terminal.latestCursor === 'string' &&
    terminal.oldestCursor !== terminal.latestCursor
  ) {
    // A tail preview's next cursor is already latest, so oldestCursor is the retained history entry point.
    const command = formatTerminalReadCommand(invocation, invocation.limit)
    const limit = invocation.limit === undefined ? ' --limit <count>' : ''
    return `warning: output limited; page retained output with ${command} --cursor ${quoteCliCommandArgument(terminal.oldestCursor)}${limit}`
  }
  return 'warning: output limited'
}
