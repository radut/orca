import type { TerminalRunFactsRegister } from './terminal/lifecycle/terminal-run-facts'
import { claudeTerminalPromptChannel } from './claude-terminal-prompt-channel'

/** What pointer delivery reads about input: the person's keystrokes, and the agent's own prompt channel. */
export function orchestrationPointerInputDeps(
  runFacts: Pick<TerminalRunFactsRegister, 'readLastTypedInputAt'>
) {
  return {
    readLastTypedInputAt: (ptyId: string) => runFacts.readLastTypedInputAt(ptyId),
    resolvePromptChannel: claudeTerminalPromptChannel
  }
}
