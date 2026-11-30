import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const ORCHESTRATION_SERVER_LEASE_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['orchestration', 'server-list'],
    summary: 'List paired servers with the lease on each',
    usage: 'orca orchestration server-list [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      "A server running this Orca's work is probed every 10 s; live means it answered within ORCA_FEDERATION_LEASE_SUSPECT_MS (45 s), suspect means it did not.",
      'Silence alone never makes a server lost: lost needs ORCA_FEDERATION_EVIDENCE_COMMAND to report it gone, server-lost, a different server answering, or its removal.',
      'A dispatch is restarted when its server answers from a restarted host or container, so its agent is gone unless something resumed it.'
    ]
  },
  {
    path: ['orchestration', 'server-lost'],
    summary: 'Mark a silent paired server lost so its work is re-placed',
    usage: 'orca orchestration server-lost --server <server> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'server'],
    notes: [
      'Use only once the server is known to be off (machine powered off, pod deleted and fenced): work still running there would run twice.',
      'A server that answers again is live again; its dispatches report recovered, or zombie when they were already replaced.'
    ]
  },
  {
    path: ['orchestration', 'lease-resolve'],
    summary: 'Settle a lost or restarted dispatch lease',
    usage:
      'orca orchestration lease-resolve --dispatch <dispatch_id> --resolution <replaced|resumed|moving|abandoned> [--replacement <dispatch_id>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'dispatch', 'resolution', 'replacement'],
    notes: [
      'Compare-and-set: of two callers only one resolves a lease; the other gets resolved false.',
      'moving marks a deliberate move before its stop, so no lost event follows; resumed puts the lease back to live.'
    ]
  }
]
