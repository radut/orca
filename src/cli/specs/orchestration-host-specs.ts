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
      'orca orchestration host-set --host <name|local> [--class <coordinator|server|laptop|ephemeral>] [--accepts <light,heavy>] [--trust <owner|restricted|none>] [--label <key=value>]... [--unlabel <key,...>] [--max-workers <n|null>] [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'host',
      'class',
      'accepts',
      'trust',
      'label',
      'unlabel',
      'max-workers'
    ],
    repeatableFlags: ['label'],
    notes: [
      'Only the fields given change. A new host starts as class=server, accepts=light,heavy, trust=none; this Orca (`local`) as class=coordinator, accepts=light.',
      'Raising trust is done by a person in the Orca app or on a paired phone; the CLI and agents can only lower it. A host that later reports another installation drops to trust=none.',
      '`worker-start --on` takes a host name, `local`, `any`, or key=value terms joined by commas: pool=<p>, os=<linux|darwin|win32>, class=<c>, label=<k>=<v>.'
    ],
    examples: [
      'orca orchestration host-set --host build-box --label pool=home --class server --max-workers 3',
      'orca orchestration worker-start --on pool=home --spec "run the tests" --agent claude'
    ]
  },
  {
    path: ['orchestration', 'relay-client-reset'],
    summary: 'Forget which coordinator set this host’s model relay, and its certificate',
    usage: 'orca orchestration relay-client-reset [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Only from the host’s own app (the CLI is refused, since agents run it too); on a headless host, delete relay-client/relay.json in its user data instead. Use it after the host moved to another coordinator or was paired again: the next coordinator to issue its relay certificate becomes its relay. The host key stays.'
    ]
  }
]
