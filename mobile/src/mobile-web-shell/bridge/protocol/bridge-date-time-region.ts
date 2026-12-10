import * as z from 'zod'
import { REGION_SUBTAG } from '../../../../../src/shared/i18n/regional-date-time-format'

// The phone's Region setting and 12/24-hour clock, which page dates follow instead of the language's.
export const BridgeDateTimeRegionSchema = z.object({
  region: z.string().regex(REGION_SUBTAG).nullable(),
  hourCycle: z.enum(['h12', 'h23']).nullable()
})

export type BridgeDateTimeRegion = z.infer<typeof BridgeDateTimeRegionSchema>
