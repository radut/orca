import type { WorkWeight } from './host-registry-contract'

/** An elastic set of hosts a recipe makes on demand (e.g. Kubernetes sandboxes): its members join
 *  the registry like any paired server, labelled pool=<name>. */
export type HostPool = {
  /** What `--on pool=<name>` names. */
  name: string
  /** The checkout whose orca.yaml declares the recipe; its scripts run from there. */
  repoPath: string
  /** An `environmentRecipes` id whose create/resume return an orca-server pairing code. */
  recipeId: string
  /** Members at once, running or suspended. */
  maxMembers: number
  /** Workers (and jobs) one member takes at once. */
  memberMaxWorkers: number
  /** A member with no work for this long is suspended; 0 keeps members running. */
  idleSuspendSeconds: number
  accepts: WorkWeight[]
  labels: Record<string, string>
}

export const POOL_MEMBER_STATES = [
  'creating',
  'ready',
  'suspending',
  'suspended',
  'resuming',
  'destroying',
  'failed'
] as const
export type PoolMemberState = (typeof POOL_MEMBER_STATES)[number]

export type PoolMember = {
  instanceId: string
  pool: string
  /** Its paired server, once create answered. */
  environmentId: string | null
  state: PoolMemberState
  idleSince: string | null
  lastError: string | null
  updatedAt: string
}

export type HostPoolStatus = { pool: HostPool; members: PoolMember[] }
export type HostPoolListResult = { pools: HostPoolStatus[] }

/** The exit status a create or resume step uses for "no capacity now" (EX_TEMPFAIL). */
export const POOL_NO_CAPACITY_EXIT_CODE = 75
