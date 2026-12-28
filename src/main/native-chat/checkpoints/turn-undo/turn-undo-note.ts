import type { AgentSessionTurnUndoMode } from '../../../../shared/agent-session/lifecycle/turn-undo/agent-session-turn-undo'

const MAX_NOTE_PATHS = 20

/** What the agent's next prompt says about files the person put back under it. */
export function turnUndoAgentNote(
  mode: AgentSessionTurnUndoMode,
  paths: readonly string[]
): string {
  const shown = paths
    .slice(0, MAX_NOTE_PATHS)
    .map((path) => `- ${path.replaceAll('</orca-note', '<\\/orca-note')}`)
  if (paths.length > MAX_NOTE_PATHS) {
    shown.push(`- and ${paths.length - MAX_NOTE_PATHS} more`)
  }
  const what =
    mode === 'undo'
      ? 'The person undid the changes you made to these files in an earlier turn, outside this conversation.'
      : 'The person undid and then restored the changes you made to these files in an earlier turn.'
  return `<orca-note>\n${what} Read them again before you edit them; they may differ from what you last wrote.\n${shown.join('\n')}\n</orca-note>`
}
