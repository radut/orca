import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import type { getNativeChatAgentAutoRestartSearchEntry } from './native-chat-agent-auto-restart-search-entry'

type NativeChatAgentAutoRestartSettingProps = {
  entry: ReturnType<typeof getNativeChatAgentAutoRestartSearchEntry>
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  forceVisible: boolean
}

export function NativeChatAgentAutoRestartSetting({
  entry,
  settings,
  updateSettings,
  forceVisible
}: NativeChatAgentAutoRestartSettingProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <SearchableSetting
      {...entry}
      id={entry.targetSectionId}
      forceVisible={forceVisible}
      className="max-w-none"
    >
      <SettingsSwitchRow
        label={entry.title}
        description={entry.description}
        checked={settings.nativeChatAgentAutoRestart !== false}
        ariaLabel={t(
          'components.settings.nativeChat.agentAutoRestartToggle',
          'Toggle automatic restart of chat agents'
        )}
        onChange={() =>
          updateSettings({
            nativeChatAgentAutoRestart: settings.nativeChatAgentAutoRestart === false
          })
        }
      />
    </SearchableSetting>
  )
}
