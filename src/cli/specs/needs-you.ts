import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

const SCOPE_NOTE =
  'Asks this machine and every paired Orca server (SSH hosts and fleet workers show up through the host running them); --environment asks one server only. A server that does not answer in 10s is listed under "Not checked".'

export const NEEDS_YOU_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['needs-you', 'list'],
    summary: 'List every agent, bot item and access request waiting on you, oldest first',
    usage: 'orca needs-you list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Lists agents asking a question or waiting on a permission prompt, bot items in Needs you (not snoozed), and access requests.',
      SCOPE_NOTE
    ],
    examples: ['orca needs-you list', 'orca needs-you list --json']
  },
  {
    path: ['needs-you', 'next'],
    summary: 'Show the next thing waiting on you and bring an agent up in the desktop app',
    usage: 'orca needs-you next [--after <key>] [--no-focus] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'after', 'no-focus'],
    notes: [
      'Without --after, the oldest. --after <key> (the key `next` or `list` printed) gives the one after it, wrapping to the oldest, so repeated calls cycle through everything waiting.',
      'An agent is focused in the desktop app unless --no-focus; an item or access request prints how to answer it.',
      SCOPE_NOTE
    ],
    examples: [
      'orca needs-you next',
      "orca needs-you next --after 'local/agent:tab-1:leaf-1'",
      'orca needs-you next --no-focus --json'
    ]
  }
]
