import type { HandlerGroup } from './handler-group-manifest'

/** Fleet commands (leases, host registry, jobs, pools), loaded on their own. */
export const ORCHESTRATION_FLEET_HANDLER_GROUP: HandlerGroup = {
  name: 'orchestration-fleet',
  keys: [
    'orchestration server-list',
    'orchestration server-lost',
    'orchestration server-away',
    'orchestration server-back',
    'orchestration server-left',
    'orchestration lease-resolve',
    'orchestration host-list',
    'orchestration host-set',
    'orchestration host-repo-link',
    'orchestration host-repo-links',
    'orchestration job-start',
    'orchestration job-show',
    'orchestration job-list',
    'orchestration pool-set',
    'orchestration pool-list',
    'orchestration pool-remove',
    'orchestration project-limit',
    'orchestration project-limits'
  ],
  load: async () =>
    (await import('../orchestration/fleet-handlers.js')).ORCHESTRATION_FLEET_HANDLERS
}
