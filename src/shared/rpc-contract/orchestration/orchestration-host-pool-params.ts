import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { HOST_TRUST_TIERS, WORK_WEIGHTS } from '../../orchestration/hosts/host-registry-contract'

const poolName = () => z.string().regex(/^[a-z][a-z0-9-]{0,39}$/, 'Pool names are lowercase words')

/** Only the fields given change; a new pool needs its repo and recipe. */
export const PoolSetParams = lazyZodSchema(() =>
  z
    .object({
      pool: poolName(),
      repoPath: z.string().min(1).max(4096).optional(),
      recipeId: z.string().min(1).max(256).optional(),
      maxMembers: z.number().int().min(1).max(64).optional(),
      memberMaxWorkers: z.number().int().min(1).max(16).optional(),
      idleSuspendSeconds: z.number().int().min(0).max(86_400).optional(),
      accepts: z.array(z.enum(WORK_WEIGHTS)).min(1).optional(),
      trust: z.enum(HOST_TRUST_TIERS).optional(),
      labels: z
        .record(z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,62}$/), z.string().min(1).max(128))
        .optional()
    })
    .strict()
)

export const PoolListParams = lazyZodSchema(() =>
  z.object({ pool: poolName().optional() }).strict()
)

export const PoolRemoveParams = lazyZodSchema(() =>
  z.object({ pool: poolName(), destroyMembers: z.boolean().optional() }).strict()
)
