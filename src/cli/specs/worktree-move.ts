import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const WORKTREE_MOVE_COMMAND_SPEC: CommandSpec = {
  path: ['worktree', 'move'],
  summary: 'Move a workspace to another computer, uncommitted work, chats and terminals included',
  rootHelp: {
    section: 'Worktrees',
    summary: 'Move a workspace to another computer with its work and chats'
  },
  usage:
    'orca worktree move --worktree <selector> --to <host> [--from <host>] [--repo <selector>] [--force] [--dry-run] [--json]',
  allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'to', 'from', 'repo', 'force', 'dry-run'],
  notes: [
    'Needs the worker fleet on. --to and --from name a paired computer (or here); --from defaults to this computer.',
    'A git workspace carries its branch, commits and staged, unstaged and untracked files (not ignored ones, nor secret-looking ones like .env); the target rebuilds it in a new worktree of the same project, cloning the project from its origin remote when the target has none. A folder workspace copies its files into the same-named project group there.',
    'Its Claude and Codex chats move with it and resume there; its other terminals close and open fresh there. The workspace is removed from where it was once the target opened it and every chat followed; until then it stays.',
    'Before anything moves the target is checked: reachable, the project present or clonable, room for the chats by fleet limits. A refusal says why. --dry-run stops after the check.',
    '--force moves chats that are in a turn: the turn is cut and the agent resumes from where it stopped.'
  ],
  examples: [
    'orca worktree move --worktree branch:fix-login --to build-box-1',
    'orca worktree move --worktree path:/work/acme-web --to ci-pool --dry-run'
  ]
}
