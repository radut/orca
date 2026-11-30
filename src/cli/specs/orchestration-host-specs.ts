import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_HOST_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'host-list'],
    summary: 'List the hosts work can be placed on, with their settings, lease and load',
    usage: 'orca orchestration host-list [--refresh] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'refresh'],
    booleanFlags: ['refresh'],
    notes: [
      'Every paired server plus this Orca itself (`local`). Settings are yours; facts (os, Orca version, agent CLIs) are what each host last said about itself; the lease state is read live from liveness.',
      '--refresh asks every host whose lease is live (or unknown) about itself now.'
    ],
    examples: ['orca orchestration host-list', 'orca orchestration host-list --refresh --json']
  },
  {
    path: ['orchestration', 'host-set'],
    summary: 'Set a host’s class, accepted work, trust, labels or worker cap',
    usage:
      'orca orchestration host-set --host <name|local> [--class <coordinator|server|laptop|ephemeral>] [--accepts <light,heavy>] [--trust <owner|restricted|none>] [--label <key=value>]... [--unlabel <key,...>] [--max-workers <n|null>] [--ram-reserve-mib <n|null>] [--disk-floor-mib <n|null>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'host',
      'class',
      'accepts',
      'trust',
      'label',
      'unlabel',
      'max-workers',
      'ram-reserve-mib',
      'disk-floor-mib'
    ],
    repeatableFlags: ['label'],
    notes: [
      'Only the fields given change. A new host starts as class=server, accepts=light,heavy, trust=none; this Orca (`local`) as class=coordinator, accepts=light.',
      '--ram-reserve-mib is the RAM always kept free for the host itself (default max(1.5 GiB, 10% of its RAM)); --disk-floor-mib the disk always kept free on its worktree volume (default 4 GiB); null restores the default. host-list shows both with what this Orca’s work holds there.',
      'Raising trust is done by a person in the Orca app or on a paired phone; the CLI and agents can only lower it. A host that later reports another installation drops to trust=none.',
      '`worker-start --on` takes a host name, `local`, `any`, or key=value terms joined by commas: pool=<p>, os=<linux|darwin|win32>, class=<c>, label=<k>=<v>.'
    ],
    examples: [
      'orca orchestration host-set --host build-box --label pool=home --class server --max-workers 3',
      'orca orchestration worker-start --on pool=home --spec "run the tests" --agent claude'
    ]
  },
  {
    path: ['orchestration', 'host-repo-link'],
    summary: 'Link a host’s repository to this Orca’s checkout of it, for git through the relay',
    usage:
      'orca orchestration host-repo-link --host <name> --host-repo <selector on the host> (--repo <repo here> | --remove) [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'host', 'host-repo', 'repo', 'remove'],
    booleanFlags: ['remove'],
    notes: [
      'Work started on the host with --repo <selector> gets git through the coordinator only from the linked checkout here: fetch from its remotes (and submodules), push only to its push remote. Without a link that work has no git through the relay.',
      '--host-repo is compared without case, a trailing slash or .git; --repo is this Orca’s repository by ID, path or exact name.',
      'Adding a link is done by a person in the Orca app or on a paired phone (the CLI may only --remove), like raising trust.'
    ],
    examples: ['orca orchestration host-repo-link --host build-box --host-repo app --repo app']
  },
  {
    path: ['orchestration', 'host-repo-links'],
    summary: 'List host repo links',
    usage: 'orca orchestration host-repo-links [--host <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'host']
  }
]
