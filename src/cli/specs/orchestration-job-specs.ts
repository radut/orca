import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_JOB_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'job-start'],
    summary: 'Run a command in a terminal on a placed host (a build, test or check; no agent)',
    usage:
      'orca orchestration job-start --on <server|local|any|key=value,...> --worktree <selector on that host> --command <text> [--weight <light|heavy>] [--wait] [--retry-request <id>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'on',
      'worktree',
      'command',
      'weight',
      'wait',
      'retry-request',
      'from'
    ],
    booleanFlags: ['wait'],
    notes: [
      'Placement is the same as worker-start --on: live hosts only, that accept the --weight (heavy by default) and have room; no agent login is needed. The command runs in a new terminal in --worktree on that host, and the shell exits with its status.',
      '--wait follows the job until it ends, prints its last output lines and exits with its status. Without it, read it later with job-show; the full output stays in the terminal (`orca terminal read --environment <host> --terminal <handle>`).',
      'A retry with the same --retry-request returns the same job instead of starting another. Windows hosts are not supported yet.'
    ],
    examples: [
      'orca orchestration job-start --on pool=home --worktree path:/srv/src/app --command "pnpm test" --wait',
      'orca orchestration job-start --on local --weight light --worktree active --command "git status"'
    ]
  },
  {
    path: ['orchestration', 'job-show'],
    summary: 'Show a command job: its state, exit status and last output lines',
    usage: 'orca orchestration job-show --job <job_id> [--wait-ms <ms>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'job', 'wait-ms'],
    examples: ['orca orchestration job-show --job job_0123456789ab --wait-ms 30000']
  },
  {
    path: ['orchestration', 'job-list'],
    summary: 'List recent command jobs',
    usage: 'orca orchestration job-list [--limit <n>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'limit']
  }
]
