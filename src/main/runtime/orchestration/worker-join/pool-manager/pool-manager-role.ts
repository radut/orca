/** The chart sets this on its manager Deployment; nowhere else does Orca touch Kubernetes. */
export function isPoolManager(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ORCA_POOL_MANAGER === '1'
}

/** Host label marking a joined Orca as the manager of the pool it names; such a host takes no work. */
export const POOL_MANAGER_LABEL = 'orca.dev/pool-manager'

/** Only the manager joins with its link, and only with it. */
export { POOL_MANAGER_LINK_LABEL } from '../../../../../shared/orchestration/worker-join/pool-on-demand-settings'

/** Pods may restart (a member rejoining while its old row is still connected-looking): a little slack. */
export const ON_DEMAND_SEAT_SLACK = 2
