import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  HOST_CLASSES,
  HOST_TRUST_TIERS,
  WORK_WEIGHTS
} from '../../orchestration/hosts/host-registry-contract'

export const HostListParams = lazyZodSchema(() =>
  z.object({ refresh: z.boolean().optional() }).strict()
)

const LabelKey = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,62}$/, 'Label keys are lowercase words')
const LabelValue = z.string().min(1).max(128)

/** Only the fields given change; the rest keep their stored or default value. */
export const HostSetParams = lazyZodSchema(() =>
  z
    .object({
      host: z.string().min(1).max(256),
      hostClass: z.enum(HOST_CLASSES).optional(),
      accepts: z.array(z.enum(WORK_WEIGHTS)).optional(),
      trust: z.enum(HOST_TRUST_TIERS).optional(),
      labels: z.record(LabelKey, LabelValue).optional(),
      unlabel: z.array(LabelKey).optional(),
      maxWorkers: z.number().int().min(0).max(1000).nullable().optional()
    })
    .strict()
)
