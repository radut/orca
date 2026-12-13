import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { HOST_TRUST_TIERS, WORK_WEIGHTS } from '../hosts/host-registry-contract'
import { HOST_JOIN_LINK_MAX_TTL_SECONDS, JOIN_LINK_KINDS } from './worker-join-contract'
import { JOIN_LINK_MAX_CHARACTERS } from './worker-join-link'

const poolName = () =>
  z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/)

export const WorkerJoinLinkCreateParams = lazyZodSchema(() =>
  z
    .object({
      kind: z.enum(JOIN_LINK_KINDS),
      pool: poolName().optional(),
      label: z.string().min(1).max(80).optional(),
      trust: z.enum(HOST_TRUST_TIERS).optional(),
      ttlSeconds: z.number().int().min(60).max(HOST_JOIN_LINK_MAX_TTL_SECONDS).optional()
    })
    .strict()
    .refine((p) => (p.kind === 'pool') === (p.pool !== undefined), {
      message: 'pool links name their pool; host links name none'
    })
)

export const WorkerJoinLinkListParams = lazyZodSchema(() => z.object({}).strict())
export const WorkerJoinLinkRevokeParams = lazyZodSchema(() =>
  z.object({ id: z.string().min(1).max(64) }).strict()
)
export const JoinedWorkerListParams = lazyZodSchema(() => z.object({}).strict())
export const JoinedWorkerRemoveParams = lazyZodSchema(() =>
  z.object({ host: z.string().min(1).max(256) }).strict()
)

/** repository@sha256:<64 hex>: a pool's image is always pinned by digest. */
export const WORKER_IMAGE_DIGEST = /^[a-z0-9][a-z0-9._/:-]*@sha256:[0-9a-f]{64}$/
const K8S_NAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/

export const JoinablePoolInputSchema = lazyZodSchema(() =>
  z
    .object({
      name: poolName(),
      maxMembers: z.number().int().min(1).max(64),
      // null: Auto, agents start while the pod's free RAM, CPU and disk cover them.
      memberMaxWorkers: z.number().int().min(1).max(16).nullable().default(null),
      accepts: z.array(z.enum(WORK_WEIGHTS)).min(1).default(['light', 'heavy']),
      labels: z.record(z.string().max(63), z.string().max(63)),
      trust: z.enum(HOST_TRUST_TIERS),
      size: z.object({
        cpu: z.number().positive().max(64),
        memoryMib: z.number().int().min(512).max(262_144),
        ephemeralMib: z.number().int().nonnegative().max(1_048_576).default(0)
      }),
      image: z.string().max(512).regex(WORKER_IMAGE_DIGEST),
      namespace: z.string().min(1).max(63).regex(K8S_NAME),
      // Absent on pools made before it was a choice: they kept a volume per pod.
      persistentStorage: z.boolean().optional(),
      storageClass: z.string().min(1).max(253).nullable(),
      storageGib: z.number().int().min(1).max(4096)
    })
    .strict()
)

export const JoinablePoolCreateParams = lazyZodSchema(() =>
  z.object({ pool: JoinablePoolInputSchema }).strict()
)
export const JoinablePoolListParams = lazyZodSchema(() => z.object({}).strict())
export const JoinablePoolNameParams = lazyZodSchema(() => z.object({ pool: poolName() }).strict())

export const WorkerJoinLocalParams = lazyZodSchema(() =>
  z.object({ link: z.string().min(1).max(JOIN_LINK_MAX_CHARACTERS) }).strict()
)
export const WorkerImageSetParams = lazyZodSchema(() =>
  z
    .object({
      image: z.string().max(512).regex(WORKER_IMAGE_DIGEST).nullable(),
      version: z.string().min(1).max(64).nullable().optional()
    })
    .strict()
)
const OCI_CHART = /^oci:\/\/[a-z0-9][a-z0-9._/:-]*$/
const CHART_VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,63}$/

export const WorkerChartSetParams = lazyZodSchema(() =>
  z.union([
    z
      .object({
        ref: z.string().max(512).regex(OCI_CHART),
        version: z.string().regex(CHART_VERSION)
      })
      .strict(),
    z.object({ ref: z.null() }).strict()
  ])
)
export const WorkerImageGetParams = lazyZodSchema(() => z.object({}).strict())
export const WorkerJoinLeaveLocalParams = lazyZodSchema(() => z.object({}).strict())
