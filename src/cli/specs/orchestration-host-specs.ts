import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_HOST_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'fleet', 'on'],
    summary: 'Turn the worker fleet on for the Orca host',
    usage: 'orca orchestration fleet on [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'The same switch as Settings > Experimental > Worker fleet, for a host with no window such as `orca serve`.'
    ],
    examples: ['orca orchestration fleet on', 'orca orchestration fleet on --environment build-box']
  },
  {
    path: ['orchestration', 'fleet', 'off'],
    summary: 'Turn the worker fleet off for the Orca host',
    usage: 'orca orchestration fleet off [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: ['ORCA_WORKER_FLEET=1 in the environment of `orca serve` keeps it on regardless.'],
    examples: ['orca orchestration fleet off']
  },
  {
    path: ['orchestration', 'fleet-page', 'on'],
    summary: 'Turn the Fleet page on for the Orca host and the phones paired with it',
    usage: 'orca orchestration fleet-page on [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: ['The same switch as Settings > Experimental > Fleet dashboard.'],
    examples: ['orca orchestration fleet-page on']
  },
  {
    path: ['orchestration', 'fleet-page', 'off'],
    summary: 'Turn the Fleet page off for the Orca host',
    usage: 'orca orchestration fleet-page off [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['orca orchestration fleet-page off']
  },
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
    // --host names the fleet host here, not the CLI route: list such commands in hostFlagNamesFleetHost.
    path: ['orchestration', 'host-set'],
    summary: 'Set a host’s class, accepted work, trust, labels or worker cap',
    usage:
      'orca orchestration host-set --host <name|local> [--class <coordinator|server|laptop|ephemeral>] [--accepts <light,heavy>] [--trust <owner|restricted|none>] [--label <key=value>]... [--unlabel <key,...>] [--max-workers <n|null>] [--worker-ram <size|null>] [--worker-cpu <n|null>] [--ram-reserve <size|null>] [--disk-floor <size|null>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'host',
      'class',
      'accepts',
      'trust',
      'label',
      'unlabel',
      'max-workers',
      'worker-ram',
      'worker-cpu',
      'ram-reserve',
      'disk-floor'
    ],
    repeatableFlags: ['label'],
    notes: [
      'Only the fields given change. A new host starts as class=server, accepts=light,heavy, trust=none; this Orca (`local`) as class=coordinator, accepts=light.',
      '--worker-ram (e.g. 6g) and --worker-cpu cap what workers may use on the host, by the sum of their declared needs, for hosts that also run your own chats; each start still needs that much of the host’s live free RAM, and the tighter limit wins. Unset (null) means no budget: live free RAM less the reserve. --max-workers caps how many run at once. All of them hold for --on <host> as well as selectors and --spread.',
      '--ram-reserve is the RAM always kept free for the host itself (default max(1.5 GiB, 10% of its RAM)); --disk-floor the disk always kept free on its worktree volume (default 4 GiB). Sizes take 6g, 1536m or plain MiB; null restores the default. host-list shows each with what this Orca’s work holds there.',
      'Raising trust is done by a person in the Orca app or on a paired phone; the CLI and agents can only lower it. A host that later reports another installation drops to trust=none.',
      '`worker-start --on` takes a host name, `local`, `any`, or key=value terms joined by commas: pool=<p>, os=<linux|darwin|win32>, class=<c>, label=<k>=<v>.'
    ],
    examples: [
      'orca orchestration host-set --host build-box --label pool=home --class server --max-workers 3',
      'orca orchestration host-set --host home-server --worker-ram 6g --max-workers 3',
      'orca orchestration worker-start --on pool=home --spec "run the tests" --agent claude'
    ]
  },
  {
    path: ['orchestration', 'project-limit'],
    summary: 'Cap how many workers one project runs at once, on every host and pool',
    usage: 'orca orchestration project-limit --repo <selector> --max-workers <n|null> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'repo', 'max-workers'],
    notes: [
      'A project is the repository a start names with --repo (compared without case, a trailing slash or .git). A start that would exceed the limit is refused with "project max: N of M workers ... running or starting", or waits with --queue-ms; --spread plans count it too. null removes the limit. Starts naming a repository linked with host-repo-link count under that link’s checkout here, however they spell it. From the CLI or an agent a limit can only be lowered (or set where none was); raising or removing it is done by a person in the Orca app or on a paired phone, as raising trust is. The same holds for host-set’s worker budget and reserves.'
    ],
    examples: ['orca orchestration project-limit --repo app --max-workers 4']
  },
  {
    path: ['orchestration', 'project-limits'],
    summary: 'List project worker limits with the workers each counts now',
    usage: 'orca orchestration project-limits [--json]',
    allowedFlags: [...GLOBAL_FLAGS]
  },
  {
    path: ['orchestration', 'host-repo-link'],
    summary:
      'Link a host’s repository to this Orca’s checkout of it, for git through the credential gateway',
    usage:
      'orca orchestration host-repo-link --host <name> --host-repo <selector on the host> (--repo <repo here> | --remove) [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'host', 'host-repo', 'repo', 'remove'],
    booleanFlags: ['remove'],
    notes: [
      'Work started on the host with --repo <selector> gets git through the coordinator only from the linked checkout here: fetch from its remotes (and submodules), push only to its push remote. Without a link that work has no git through the credential gateway.',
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
