import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const WORKER_JOIN_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['join'],
    summary: 'Make the Orca running here a worker of a coordinator, with a join link it minted',
    usage: 'orca join [-] [--link-file <path>] [--json]   (or pipe the link on stdin)',
    allowedFlags: [...GLOBAL_FLAGS, 'link-file', 'source'],
    // Only `-` (stdin, the default): a link given here would show in `ps`.
    positionalArgs: ['source'],
    notes: [
      'The coordinator owner makes the link in the Orca app or on a paired phone (Fleet → Generate worker join link). Host links work once and expire; pool links are for the Kubernetes chart.',
      'The link is read from stdin or a file, never from the command line, where other users could read it.',
      'This Orca then dials the coordinator and keeps that one connection open; it pairs with nothing else and takes work only from it. Needs the worker fleet on here (`orca orchestration fleet on`).',
      'Run `orca leave` to stop being a worker. A coordinator that removes this worker ends it the same way.'
    ],
    examples: ['pbpaste | orca join', 'orca join --link-file ./join-link', 'orca join -']
  },
  {
    path: ['leave'],
    summary: 'Stop being a worker of a coordinator',
    usage: 'orca leave [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Closes the connection to the coordinator and forgets it. Work still running here is seen as lost by the coordinator and resumed elsewhere.'
    ]
  },
  {
    path: ['orchestration', 'join-links'],
    summary: 'List the worker join links this coordinator minted',
    usage: 'orca orchestration join-links [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Links are minted and revoked by a person in the Orca app or on a paired phone; the secret is never listed.'
    ]
  },
  {
    path: ['orchestration', 'joined-workers'],
    summary: 'List the machines that joined this coordinator as workers',
    usage: 'orca orchestration joined-workers [--json]',
    allowedFlags: [...GLOBAL_FLAGS]
  }
]
