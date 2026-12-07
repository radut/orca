import type { PoolMember } from '../hosts/host-pool-contract'
import type { FleetHost, FleetPool } from './fleet-dashboard-contract'
import type { FleetTranslate } from './fleet-dashboard-text'

export type FleetPoolMemberView =
  | 'running'
  | 'warm'
  | 'starting'
  | 'suspended'
  | 'removing'
  | 'failed'

export function fleetPoolMemberView(
  member: PoolMember,
  host: FleetHost | undefined
): FleetPoolMemberView {
  switch (member.state) {
    case 'ready':
      return (host?.load ?? 0) > 0 ? 'running' : 'warm'
    case 'creating':
    case 'resuming':
      return 'starting'
    case 'suspending':
    case 'suspended':
      return 'suspended'
    case 'destroying':
      return 'removing'
    case 'failed':
      return 'failed'
  }
}

/** An on-demand pool's members in one line: busy, idle and starting of its max. */
export function fleetPoolMembersText(
  t: FleetTranslate,
  pool: FleetPool,
  hosts: readonly FleetHost[]
): string {
  const byId = new Map(hosts.map((h) => [h.environmentId, h]))
  let busy = 0
  let idle = 0
  let starting = 0
  for (const member of pool.members) {
    const view = fleetPoolMemberView(
      member,
      member.environmentId ? byId.get(member.environmentId) : undefined
    )
    if (view === 'running') {
      busy++
    } else if (view === 'warm') {
      idle++
    } else if (view === 'starting') {
      starting++
    }
  }
  return t(
    'fleet.pool.membersLine',
    '{{busy}} busy · {{idle}} idle · {{starting}} starting of {{max}}',
    {
      busy,
      idle,
      starting,
      max: pool.pool.maxMembers
    }
  )
}
