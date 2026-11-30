import type { HostPool } from '../../../../../shared/orchestration/hosts/host-pool-contract'

/** The recipe has no room now (its create or resume exited 75); not a failure of the member. */
export class PoolCapacityError extends Error {}

/** A member's paired server and the recipe's own record of it (opaque here). */
export type PoolMemberMade = { environmentId: string; recipeResult: unknown }

/**
 * What pools need from the host side: running the pool's recipe and pairing or re-pointing the
 * server it makes. The desktop and headless hosts install it; a runtime without it has no pools.
 */
export type HostPoolRecipePort = {
  create(pool: HostPool, instanceId: string): Promise<PoolMemberMade>
  /** Returns the recipe result to keep; the member keeps its environment and pairing. */
  resume(
    pool: HostPool,
    instanceId: string,
    environmentId: string,
    recipeResult: unknown
  ): Promise<unknown>
  suspend(pool: HostPool, instanceId: string, recipeResult: unknown): Promise<void>
  destroy(
    pool: HostPool,
    instanceId: string,
    environmentId: string | null,
    recipeResult: unknown
  ): Promise<void>
  /** Whether a failure is the recipe's "no capacity" answer. */
  isCapacityError(error: unknown): boolean
}

let installed: HostPoolRecipePort | null = null

/** Installed once by the host process at startup. */
export function installHostPoolRecipes(port: HostPoolRecipePort | null): void {
  installed = port
}

export function hostPoolRecipes(): HostPoolRecipePort | null {
  return installed
}
