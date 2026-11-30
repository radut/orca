import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_POOL_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'pool-set'],
    summary: 'Declare or change an elastic pool of hosts made by an environment recipe',
    usage:
      'orca orchestration pool-set --pool <name> [--repo <path> --recipe <id>] [--max-members <n>] [--member-workers <n>] [--idle-suspend-min <n>] [--accepts <light,heavy>] [--trust <owner|restricted|none>] [--label <key=value>]... [--json]',
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'pool',
      'repo',
      'recipe',
      'max-members',
      'member-workers',
      'idle-suspend-min',
      'accepts',
      'trust',
      'label'
    ],
    repeatableFlags: ['label'],
    notes: [
      'The recipe is an `environmentRecipes` entry in --repo/orca.yaml whose create and resume print an orca-server pairing code; create is keyed by ORCA_VM_INSTANCE_ID, and an exit status of 75 means "no capacity now".',
      'pool-set and pool-remove are yours to run outside an agent session: the recipe is read and pinned when you declare the pool, and a changed recipe is not run until you declare it again.',
      'Members join the host registry as class=ephemeral with the pool’s labels plus pool=<name> and the pool’s --trust (none by default; giving members trust is done by a person in the Orca app or on a paired phone). `worker-start --on pool=<name>` (or job-start) places on a live member with room; when none fits, the pool wakes a suspended member or creates one up to --max-members, else refuses with the reason.',
      'A member with no work for --idle-suspend-min minutes (15 by default; 0 keeps them running) is suspended; it keeps its disk and wakes on the next start. Only the fields given change.'
    ],
    examples: [
      'orca orchestration pool-set --pool k8s --repo /srv/src/infra --recipe k8s-sandbox --max-members 4 --member-workers 1',
      'orca orchestration worker-start --on pool=k8s --spec "run the e2e suite" --agent claude'
    ]
  },
  {
    path: ['orchestration', 'pool-list'],
    summary: 'Show pools and their members: state, server and idle time',
    usage: 'orca orchestration pool-list [--pool <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'pool']
  },
  {
    path: ['orchestration', 'pool-remove'],
    destructive: true,
    summary: 'Remove a pool, destroying its members when asked',
    usage: 'orca orchestration pool-remove --pool <name> [--destroy-members] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'pool', 'destroy-members'],
    booleanFlags: ['destroy-members'],
    notes: [
      'A pool with members is refused unless --destroy-members: each member is destroyed by its recipe (its disk too) and unpaired.'
    ]
  }
]
