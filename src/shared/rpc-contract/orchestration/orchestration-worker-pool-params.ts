import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const WorkerPoolStatusParams = lazyZodSchema(() =>
  z.object({ pool: z.string().min(1).optional() })
)
