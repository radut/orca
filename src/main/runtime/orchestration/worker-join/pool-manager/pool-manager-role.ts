/** The chart sets this on its manager Deployment; nowhere else does Orca touch Kubernetes. */
export function isPoolManager(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ORCA_POOL_MANAGER === '1'
}

/** Host label marking a joined Orca as the manager of the pool it names; such a host takes no work. */
export const POOL_MANAGER_LABEL = 'orca.dev/pool-manager'

/** Label of an on-demand pool's manager link: only the manager joins with it, and only with it. */
export const POOL_MANAGER_LINK_LABEL = 'orca:pool-manager'

/** Pods may restart (a member rejoining while its old row is still connected-looking): a little slack. */
export const ON_DEMAND_SEAT_SLACK = 2
