import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import type { SettingsHostScope } from '../../../runtime/hosts/selection/settings-host-scope'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { NativeChatHostSwitchSetting } from './NativeChatHostSwitchSetting'
import type { getNativeChatAgentAutoRestartSearchEntry } from './native-chat-agent-auto-restart-search-entry'

type NativeChatAgentAutoRestartSettingProps = {
  entry: ReturnType<typeof getNativeChatAgentAutoRestartSearchEntry>
  settings: GlobalSettings
  /** The host whose watchdog restarts its chats' agents. */
  hostScope: SettingsHostScope
  forceVisible: boolean
}

export function NativeChatAgentAutoRestartSetting({
  entry,
  settings,
  hostScope,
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
      <NativeChatHostSwitchSetting
        settings={settings}
        hostScope={hostScope}
        settingKey="nativeChatAgentAutoRestart"
        label={entry.title}
        description={entry.description}
        ariaLabel={t(
          'components.settings.nativeChat.agentAutoRestartToggle',
          'Toggle automatic restart of chat agents'
        )}
      />
    </SearchableSetting>
  )
}
