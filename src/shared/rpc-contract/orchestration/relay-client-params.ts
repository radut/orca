import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const RelayClientCsrParams = lazyZodSchema(() => z.object({}).strict())

const Pem = (label: string) =>
  z
    .string()
    .max(16_384)
    .refine((text) => text.includes(`-----BEGIN ${label}-----`), `Expected a PEM ${label}`)

export const RelayClientCertPutParams = lazyZodSchema(() =>
  z
    .object({
      certPem: Pem('CERTIFICATE'),
      caPem: Pem('CERTIFICATE'),
      relayUrl: z.string().url().max(2048)
    })
    .strict()
)
