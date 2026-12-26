import type React from 'react'
import { useId } from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  DEFAULT_NATIVE_CHAT_LOW_MEMORY_HOLD_MIB,
  NATIVE_CHAT_LOW_MEMORY_HOLD_CHOICES,
  NATIVE_CHAT_LOW_MEMORY_HOLD_OFF
} from '../../../../../shared/native-chat/settings/native-chat-low-memory-hold'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { uiNumberFormat } from '@/i18n/ui-intl-formatters'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import type { SettingsHostScope } from '../../../runtime/hosts/selection/settings-host-scope'
import {
  getHostSettingUnsupportedNote,
  getHostSettingUpdateFailedMessage,
  useHostSetting,
  useSettingsHostLabel
} from '../host-scope/use-host-setting'
import { getChatBehaviorEntriesByKey } from './chat-behavior-search'

const MEGABYTES: Intl.NumberFormatOptions = { style: 'unit', unit: 'megabyte' }
const GIGABYTES: Intl.NumberFormatOptions = { style: 'unit', unit: 'gigabyte' }

function formatLimit(mib: number, t: Translate, intlLocale: string): string {
  if (mib === NATIVE_CHAT_LOW_MEMORY_HOLD_OFF) {
    return t('components.settings.nativeChat.lowMemoryHoldOff', 'Off')
  }
  const limit =
    mib % 1024 === 0
      ? uiNumberFormat(GIGABYTES, intlLocale).format(mib / 1024)
      : uiNumberFormat(MEGABYTES, intlLocale).format(mib)
  return mib === DEFAULT_NATIVE_CHAT_LOW_MEMORY_HOLD_MIB
    ? t('components.settings.nativeChat.lowMemoryHoldRecommended', '{{limit}} (recommended)', {
        limit
      })
    : limit
}

/** The host's available-memory floor under which new chat work waits; off by default. */
export function NativeChatLowMemoryHoldSetting({
  settings,
  updateSettings,
  hostScope,
  forceVisible
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  /** The host whose memory is read and whose chats wait. */
  hostScope: SettingsHostScope
  forceVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const labelId = useId()
  const entry = getChatBehaviorEntriesByKey().lowMemoryHold
  const hostLabel = useSettingsHostLabel(hostScope.target)
  const { setting, update } = useHostSetting({
    owner: hostScope.target,
    settingKey: 'nativeChatLowMemoryHoldMib',
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getHostSettingUpdateFailedMessage(hostLabel, t)
  })
  const mib = setting.state === 'ready' ? setting.value : null
  // Keep a hand-edited value selectable rather than showing a blank trigger.
  const options =
    mib === null || NATIVE_CHAT_LOW_MEMORY_HOLD_CHOICES.includes(mib)
      ? NATIVE_CHAT_LOW_MEMORY_HOLD_CHOICES
      : [...NATIVE_CHAT_LOW_MEMORY_HOLD_CHOICES, mib]
  return (
    <SearchableSetting
      {...entry}
      id={entry.targetSectionId}
      forceVisible={forceVisible}
      className="max-w-none"
    >
      <SettingsRow
        label={entry.title}
        description={
          setting.state === 'unsupported'
            ? getHostSettingUnsupportedNote(hostLabel, t)
            : entry.description
        }
        labelId={labelId}
        control={
          <Select
            value={mib === null ? '' : String(mib)}
            disabled={mib === null || !hostScope.available}
            onValueChange={(value) => void update(Number(value))}
          >
            <SelectTrigger size="sm" className="min-w-32" aria-labelledby={labelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((choice) => (
                <SelectItem key={choice} value={String(choice)}>
                  {formatLimit(choice, t, intlLocale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}
