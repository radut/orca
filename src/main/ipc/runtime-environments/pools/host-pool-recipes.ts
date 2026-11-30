// Pools' recipe steps on the host side: the same orca.yaml environment recipes a Cloud VM workspace
// runs, pairing (or re-pointing) the server each step returns. Installed into the runtime at startup.
import { ShellRecipeDriver } from '../../../environment-providers/shell-recipe-driver'
import { resolveRecipeForRepo } from '../../ephemeral-vm/ephemeral-vm-recipe-context'
import { applyResumedRuntimePairing } from '../../../ephemeral-vm/runtime-resume-pairing'
import { invalidateRuntimeEnvironmentTransport } from '../runtime-environments'
import { getRuntimeEnvironmentRegistryRoot } from '../catalog/runtime-environment-registry-root'
import {
  addEnvironmentFromPairingCode,
  removeEnvironment
} from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  EphemeralVmRecipeResultSchema,
  getEphemeralVmRecipeResultConnection,
  type EphemeralVmRecipeResult
} from '../../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import type { EphemeralVmRecipeContext } from '../../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-runner'
import {
  POOL_NO_CAPACITY_EXIT_CODE,
  type HostPool
} from '../../../../shared/orchestration/hosts/host-pool-contract'
import {
  PoolCapacityError,
  type HostPoolRecipePort
} from '../../../runtime/orchestration/hosts/pools/host-pool-recipe-port'

function driverFor(pool: HostPool): ShellRecipeDriver {
  const recipe = resolveRecipeForRepo(pool.repoPath, pool.recipeId)
  if (!recipe) {
    throw new Error(
      `Pool ${pool.name}: no environment recipe ${pool.recipeId} in ${pool.repoPath}/orca.yaml.`
    )
  }
  return new ShellRecipeDriver(recipe, pool.repoPath)
}

function contextFor(pool: HostPool, instanceId: string): EphemeralVmRecipeContext {
  return {
    instanceId,
    recipeId: pool.recipeId,
    repoPath: pool.repoPath,
    workspaceName: `pool ${pool.name}`
  }
}

function recipeResultOf(value: unknown, pool: HostPool): EphemeralVmRecipeResult {
  const parsed = EphemeralVmRecipeResultSchema.safeParse(value)
  if (!parsed.success) {
    throw new Error(`Pool ${pool.name}: the member's saved recipe result is not readable.`)
  }
  return parsed.data
}

function pairingCodeOf(result: EphemeralVmRecipeResult, pool: HostPool): string {
  const connection = getEphemeralVmRecipeResultConnection(result)
  if (connection.type !== 'orca-server') {
    throw new Error(`Pool ${pool.name}: its recipe must return an orca-server pairing code.`)
  }
  return connection.pairingCode
}

/** The step's own last stderr line, so "no capacity" and an expired credential read apart. */
function why(step: { stderr: string; error?: string }): string {
  return step.stderr.trim().split('\n').at(-1) || step.error || 'no output'
}

function failure(
  pool: HostPool,
  verb: string,
  step: { exitCode?: number | null; stderr: string; error?: string }
) {
  return step.exitCode === POOL_NO_CAPACITY_EXIT_CODE
    ? new PoolCapacityError(`Pool ${pool.name}: no capacity: ${why(step)}`)
    : new Error(`Pool ${pool.name}: ${verb} failed (exit ${step.exitCode ?? '?'}): ${why(step)}`)
}

export function createHostPoolRecipes(): HostPoolRecipePort {
  return {
    async create(pool, instanceId) {
      const driver = driverFor(pool)
      const start = await driver.runCreate({ context: contextFor(pool, instanceId) })
      if (!start.ok) {
        throw failure(pool, 'create', start)
      }
      try {
        const environment = await addEnvironmentFromPairingCode(
          getRuntimeEnvironmentRegistryRoot(),
          {
            name: `pool-${pool.name}-${instanceId.slice(-8)}`,
            pairingCode: pairingCodeOf(start.result, pool)
          }
        )
        return { environmentId: environment.id, recipeResult: start.result }
      } catch (error) {
        await driver
          .runDestroy({ context: start.context, recipeResult: start.result })
          .catch(() => undefined)
        throw error
      }
    },
    async resume(pool, instanceId, environmentId, saved) {
      const recipeResult = recipeResultOf(saved, pool)
      const step = await driverFor(pool).runResume({
        context: contextFor(pool, instanceId),
        recipeResult
      })
      if (!step.ok) {
        throw failure(pool, 'resume', step)
      }
      if (step.skipped) {
        return recipeResult
      }
      await applyResumedRuntimePairing({
        userDataPath: getRuntimeEnvironmentRegistryRoot(),
        environmentId,
        pairingCode: pairingCodeOf(step.result, pool),
        invalidateTransport: invalidateRuntimeEnvironmentTransport
      })
      return step.result
    },
    async suspend(pool, instanceId, saved) {
      const step = await driverFor(pool).runSuspend({
        context: contextFor(pool, instanceId),
        recipeResult: recipeResultOf(saved, pool)
      })
      if (!step.ok) {
        throw failure(pool, 'suspend', step)
      }
    },
    async destroy(pool, instanceId, environmentId, saved) {
      if (saved !== null && saved !== undefined) {
        const step = await driverFor(pool).runDestroy({
          context: contextFor(pool, instanceId),
          recipeResult: recipeResultOf(saved, pool)
        })
        if (!step.ok) {
          throw failure(pool, 'destroy', step)
        }
      }
      if (environmentId) {
        await removeEnvironment(getRuntimeEnvironmentRegistryRoot(), environmentId)
      }
    },
    isCapacityError: (error) => error instanceof PoolCapacityError
  }
}
