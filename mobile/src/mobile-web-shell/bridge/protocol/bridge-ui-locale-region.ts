import * as z from 'zod'
import { REGION_SUBTAG } from '../../../../../src/shared/i18n/regional-date-time-format'
import { SUPPORTED_UI_LOCALES } from '../../../../../src/shared/i18n/ui-locale'

// The app's resolved UI language, so page chrome matches the native chrome and the in-app override.
export const BridgeUiLocaleSchema = z.enum(SUPPORTED_UI_LOCALES)

export type BridgeUiLocale = z.infer<typeof BridgeUiLocaleSchema>

// The phone's Region setting and 12/24-hour clock, which page dates follow instead of the language's.
export const BridgeDateTimeRegionSchema = z.object({
  region: z.string().regex(REGION_SUBTAG).nullable(),
  hourCycle: z.enum(['h12', 'h23']).nullable()
})

export type BridgeDateTimeRegion = z.infer<typeof BridgeDateTimeRegionSchema>
