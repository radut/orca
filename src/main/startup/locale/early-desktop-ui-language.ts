import { prepareEarlyMainUiLanguage } from '../../i18n/main-i18n'
import { getOsDateTimeRegion } from './os-date-time-region'

/** Early dialogs format dates too: snapshot the OS region (an Electron read) before they show. */
export function prepareEarlyDesktopUiLanguage(): Promise<void> {
  getOsDateTimeRegion()
  return prepareEarlyMainUiLanguage()
}
