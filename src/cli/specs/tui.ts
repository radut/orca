import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const TUI_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['tui'],
    summary: 'Browse and drive Orca full-screen from a terminal or SSH session',
    rootHelp: {
      section: 'Startup',
      summary: 'Browse and drive Orca full-screen from a terminal or SSH'
    },
    usage: 'orca tui [--environment <name|id>] [--ascii]',
    allowedFlags: [...GLOBAL_FLAGS, 'ascii'],
    booleanFlags: ['ascii'],
    notes: [
      'Two panels: projects, workspaces, terminals and chats with their live status on the left, a read-only preview of the selected one on the right. Press ? or F1 inside for every key.',
      'Needs an interactive terminal and has no --json output; scripts use `orca worktree ps` and `orca agent list`.',
      'Status changes arrive as Orca reports them. When Orca restarts, the view says so and reconnects.',
      'It creates workspaces, terminals and agents, sends chat messages and stops a running turn after asking. It never deletes anything, changes settings or answers approvals; it shows what waits and where to answer.',
      '--ascii draws plain ASCII borders; NO_COLOR turns colors off.'
    ],
    examples: ['orca tui', 'orca tui --environment build-box', 'NO_COLOR=1 orca tui --ascii']
  }
]
