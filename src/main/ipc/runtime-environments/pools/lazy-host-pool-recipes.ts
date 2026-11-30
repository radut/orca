import {
  PoolCapacityError,
  type HostPoolRecipePort
} from '../../../runtime/orchestration/hosts/pools/host-pool-recipe-port'

/** The pool recipe port, loading the recipe runner only when a pool first needs it. */
export function lazyHostPoolRecipes(): HostPoolRecipePort {
  let loaded: Promise<HostPoolRecipePort> | null = null
  const port = () => {
    loaded ??= import('./host-pool-recipes').then(({ createHostPoolRecipes }) =>
      createHostPoolRecipes()
    )
    return loaded
  }
  return {
    create: async (...args) => (await port()).create(...args),
    resume: async (...args) => (await port()).resume(...args),
    suspend: async (...args) => (await port()).suspend(...args),
    destroy: async (...args) => (await port()).destroy(...args),
    isCapacityError: (error) => error instanceof PoolCapacityError
  }
}
