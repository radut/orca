import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

const WORKSPACE_FLAGS = ['worktree', 'dispatch'] as const
const WORKSPACE_NOTE =
  'Name the workspace with --worktree (one on this Orca) or --dispatch (a worker’s, on any host this Orca coordinates); without either, the current workspace.'

export const REVIEW_BOT_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['review-bot', 'watch'],
    summary: 'Review a workspace right after each agent turn that changes it',
    usage:
      'orca review-bot watch [--reviewer claude,codex] [--worktree <selector> | --dispatch <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...WORKSPACE_FLAGS, 'reviewer'],
    notes: [
      WORKSPACE_NOTE,
      'Off by default for every workspace. Once on, the host that owns it reviews each turn that left a new tree, from a snapshot of that turn; a newer turn cancels the running review.',
      'Findings become diff notes at once and go to the working agent when it rests. A finding that comes back unchanged after a fix round stops the reviews there and asks you.',
      'Workers started from a watched workspace are watched too.'
    ],
    examples: [
      'orca review-bot watch',
      'orca review-bot watch --dispatch ctx_123 --reviewer claude'
    ]
  },
  {
    path: ['review-bot', 'unwatch'],
    summary: 'Stop reviewing a workspace after agent turns',
    usage: 'orca review-bot unwatch [--worktree <selector> | --dispatch <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...WORKSPACE_FLAGS],
    notes: [WORKSPACE_NOTE],
    examples: ['orca review-bot unwatch --dispatch ctx_123']
  },
  {
    path: ['review-bot', 'resume'],
    summary: 'Answer the review bot: let reviews run again where it stopped and asked you',
    usage:
      'orca review-bot resume [--worktree <selector> | --dispatch <id>] [--code <code>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...WORKSPACE_FLAGS, 'code'],
    notes: [
      WORKSPACE_NOTE,
      'Clears the loop guard and the fix-round count for that workspace.',
      'From the CLI it needs the one-time --code in the stop notice, so the worker that looped cannot resume itself.'
    ],
    examples: ['orca review-bot resume --dispatch ctx_123']
  },
  {
    path: ['review-bot', 'run'],
    summary: 'Review a workspace now, on the host that owns it',
    usage:
      'orca review-bot run [--reviewer claude,codex] [--worktree <selector> | --dispatch <id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...WORKSPACE_FLAGS, 'reviewer'],
    notes: [
      WORKSPACE_NOTE,
      'The host snapshots the workspace as it is and reviews it; a worker there gets the findings at its next rest.',
      'Follow it with `orca review status --worktree id:<worktreeId> --environment <host>`.'
    ],
    examples: ['orca review-bot run --dispatch ctx_123']
  },
  {
    path: ['review-bot', 'status'],
    summary: 'Show watched workspaces, recent reviews and the review bot’s settings',
    usage:
      'orca review-bot status [--worktree <selector> | --dispatch <id>] [--limit <n>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, ...WORKSPACE_FLAGS, 'limit'],
    examples: ['orca review-bot status', 'orca review-bot status --dispatch ctx_123 --json']
  },
  {
    path: ['review-bot', 'settings'],
    summary: 'Set the review bot’s optional limits (all off by default)',
    usage:
      'orca review-bot settings [--auto-fix-rounds <n>|off] [--daily-reviews <n>|off] [--quiet-hours HH:MM-HH:MM|off] [--bot <name>|off] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'auto-fix-rounds', 'daily-reviews', 'quiet-hours', 'bot'],
    notes: [
      '--auto-fix-rounds: fix rounds per workspace before it asks you.',
      '--daily-reviews: reviews per day across watched workspaces; past it, turn reviews pause until midnight.',
      '--quiet-hours: turn reviews pause in this window (this Orca’s local time); `review-bot run` still runs.',
      '--bot: the bot made from the Fleet review template; it gets each review to triage and summarise.',
      'With no flags, prints the settings.'
    ],
    examples: [
      'orca review-bot settings --auto-fix-rounds 2 --quiet-hours 22:00-07:00',
      'orca review-bot settings --bot Reviewer'
    ]
  }
]
