// A pool server's lifecycle through its orca.yaml environment recipe: the same scripts a Cloud VM
// workspace runs, so a Kubernetes (or any other) recipe serves both.
import { ShellRecipeDriver } from '../../../environment-providers/shell-recipe-driver'
import { resolveRecipeForRepo } from '../../../ipc/ephemeral-vm/ephemeral-vm-recipe-context'
import { applyResumedRuntimePairing } from '../../../ephemeral-vm/runtime-resume-pairing'
import { invalidateRuntimeEnvironmentTransport } from '../../../ipc/runtime-environments/runtime-environments'
import {
  addEnvironmentFromPairingCode,
  removeEnvironment
} from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  getEphemeralVmRecipeResultConnection,
  type EphemeralVmRecipeResult
} from '../../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import type { EphemeralVmRecipeContext } from '../../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-runner'
import type { WorkerPool } from './worker-pool-config'

/** Exit status a create step uses for "no capacity now" (EX_TEMPFAIL): the start is queued, not failed. */
export const WORKER_POOL_NO_CAPACITY_EXIT_CODE = 75

export class WorkerPoolCapacityError extends Error {}

function driverFor(pool: WorkerPool): ShellRecipeDriver {
  const recipe = resolveRecipeForRepo(pool.repoPath, pool.recipeId)
  if (!recipe) {
    throw new Error(
      `Pool ${pool.name}: no environment recipe ${pool.recipeId} in ${pool.repoPath}/orca.yaml.`
    )
  }
  return new ShellRecipeDriver(recipe, pool.repoPath)
}

function lifecycleContext(pool: WorkerPool, instanceId: string): EphemeralVmRecipeContext {
  return {
    instanceId,
    recipeId: pool.recipeId,
    repoPath: pool.repoPath,
    workspaceName: `pool ${pool.name}`
  }
}

function pairingCodeOf(result: EphemeralVmRecipeResult, pool: WorkerPool): string {
  const connection = getEphemeralVmRecipeResultConnection(result)
  if (connection.type !== 'orca-server') {
    throw new Error(`Pool ${pool.name}: its recipe must return an orca-server pairing code.`)
  }
  return connection.pairingCode
}

function lastLine(text: string): string {
  return text.trim().split('\n').at(-1) ?? ''
}

export type CreatedPoolServer = { environmentId: string; recipeResult: EphemeralVmRecipeResult }

/** Runs create and pairs the new server; a create that exits 75 raises WorkerPoolCapacityError. */
export async function createPoolServer(args: {
  userDataPath: string
  pool: WorkerPool
  instanceId: string
}): Promise<CreatedPoolServer> {
  const { pool, instanceId } = args
  const driver = driverFor(pool)
  const start = await driver.runCreate({ context: lifecycleContext(pool, instanceId) })
  if (!start.ok) {
    const why = lastLine(start.stderr) || start.error
    if (start.exitCode === WORKER_POOL_NO_CAPACITY_EXIT_CODE) {
      throw new WorkerPoolCapacityError(why)
    }
    throw new Error(`Pool ${pool.name}: create failed: ${why}`)
  }
  try {
    const environment = await addEnvironmentFromPairingCode(args.userDataPath, {
      name: `pool-${pool.name}-${instanceId.slice(-8)}`,
      pairingCode: pairingCodeOf(start.result, pool)
    })
    return { environmentId: environment.id, recipeResult: start.result }
  } catch (error) {
    await driver
      .runDestroy({ context: start.context, recipeResult: start.result })
      .catch(() => undefined)
    throw error
  }
}

export async function suspendPoolServer(args: {
  pool: WorkerPool
  instanceId: string
  recipeResult: EphemeralVmRecipeResult
}): Promise<void> {
  const result = await driverFor(args.pool).runSuspend({
    context: lifecycleContext(args.pool, args.instanceId),
    recipeResult: args.recipeResult
  })
  if (!result.ok) {
    throw new Error(`Pool ${args.pool.name}: suspend failed: ${lastLine(result.stderr)}`)
  }
}

/** Runs resume and points the saved server at the new endpoint, keeping its pairing revision. */
export async function resumePoolServer(args: {
  userDataPath: string
  pool: WorkerPool
  instanceId: string
  environmentId: string
  recipeResult: EphemeralVmRecipeResult
}): Promise<EphemeralVmRecipeResult> {
  const result = await driverFor(args.pool).runResume({
    context: lifecycleContext(args.pool, args.instanceId),
    recipeResult: args.recipeResult
  })
  if (!result.ok) {
    const why = lastLine(result.stderr) || (result.error ?? 'resume failed')
    if (result.exitCode === WORKER_POOL_NO_CAPACITY_EXIT_CODE) {
      throw new WorkerPoolCapacityError(why)
    }
    throw new Error(`Pool ${args.pool.name}: resume failed: ${why}`)
  }
  if (result.skipped) {
    return args.recipeResult
  }
  await applyResumedRuntimePairing({
    userDataPath: args.userDataPath,
    environmentId: args.environmentId,
    pairingCode: pairingCodeOf(result.result, args.pool),
    invalidateTransport: invalidateRuntimeEnvironmentTransport
  })
  return result.result
}

export async function destroyPoolServer(args: {
  userDataPath: string
  pool: WorkerPool
  instanceId: string
  environmentId?: string
  recipeResult?: EphemeralVmRecipeResult
}): Promise<void> {
  if (args.recipeResult) {
    const result = await driverFor(args.pool).runDestroy({
      context: lifecycleContext(args.pool, args.instanceId),
      recipeResult: args.recipeResult
    })
    if (!result.ok) {
      throw new Error(`Pool ${args.pool.name}: destroy failed: ${lastLine(result.stderr)}`)
    }
  }
  if (args.environmentId) {
    await removeEnvironment(args.userDataPath, args.environmentId)
  }
}
