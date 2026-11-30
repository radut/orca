import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_WORKER_POOL_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'pool-status'],
    summary: 'Show worker pools: their servers, load and queued starts',
    usage: 'orca orchestration pool-status [--pool <name>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'pool'],
    notes: [
      'Pools are declared in orchestration-worker-pools.json in this Orca’s user data. `worker-start --on <pool>` places the worker on a pool server with room, wakes a suspended one, or creates one with the pool’s environment recipe.',
      'When every server is busy and the pool is at maxServers (or its recipe reports no capacity), the start is queued and runs on the first free server.'
    ],
    examples: ['orca orchestration pool-status', 'orca orchestration pool-status --pool k8s --json']
  }
]
