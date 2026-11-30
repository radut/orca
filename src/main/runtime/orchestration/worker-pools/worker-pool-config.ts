import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

/** Where the coordinator's worker pools are declared; edited by hand, read on every placement. */
export const WORKER_POOLS_FILE = 'orchestration-worker-pools.json'

export const WorkerPoolSchema = lazyZodSchema(() =>
  z
    .object({
      /** What `worker-start --on <name>` names. */
      name: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
      /** The checkout whose orca.yaml declares the recipe; its scripts run from there. */
      repoPath: z.string().min(1),
      /** An `environmentRecipes` id that returns an `orca-server` pairing code. */
      recipeId: z.string().min(1),
      /** Servers the pool may hold at once, running or suspended. */
      maxServers: z.number().int().min(1).max(64),
      maxWorkersPerServer: z.number().int().min(1).max(16).default(1),
      /** A server without an active worker for this long is suspended; 0 keeps it running. */
      idleSuspendSeconds: z.number().int().min(0).max(86_400).default(900)
    })
    .strict()
)

export type WorkerPool = z.infer<typeof WorkerPoolSchema>

const WorkerPoolsFileSchema = lazyZodSchema(() =>
  z.object({ pools: z.array(WorkerPoolSchema) }).strict()
)

export type WorkerPoolsReadResult =
  | { ok: true; pools: readonly WorkerPool[] }
  | { ok: false; error: string }

export function readWorkerPools(userDataPath: string): WorkerPoolsReadResult {
  const path = join(userDataPath, WORKER_POOLS_FILE)
  if (!existsSync(path)) {
    return { ok: true, pools: [] }
  }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    return { ok: false, error: `${WORKER_POOLS_FILE} is not valid JSON: ${String(error)}` }
  }
  const parsed = WorkerPoolsFileSchema.safeParse(raw)
  if (!parsed.success) {
    return {
      ok: false,
      error: `${WORKER_POOLS_FILE}: ${parsed.error.issues[0]?.message ?? 'invalid'}`
    }
  }
  const names = parsed.data.pools.map((pool) => pool.name)
  const duplicate = names.find((name, index) => names.indexOf(name) !== index)
  if (duplicate) {
    return { ok: false, error: `${WORKER_POOLS_FILE} declares pool ${duplicate} twice.` }
  }
  return { ok: true, pools: parsed.data.pools }
}

/** The pool a `--on` selector names, or undefined when it names a server (or no pools exist). */
export function findWorkerPool(userDataPath: string, selector: string): WorkerPool | undefined {
  const read = readWorkerPools(userDataPath)
  return read.ok ? read.pools.find((pool) => pool.name === selector) : undefined
}
