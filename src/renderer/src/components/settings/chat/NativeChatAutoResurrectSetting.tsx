import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import type { SettingsHostScope } from '../../../runtime/hosts/selection/settings-host-scope'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { NativeChatHostSwitchSetting } from './NativeChatHostSwitchSetting'
import type { getChatBehaviorCompactionEntries } from './chat-behavior-compaction-search'

type NativeChatAutoResurrectSettingProps = {
  entry: ReturnType<typeof getChatBehaviorCompactionEntries>['autoResurrect']
  settings: GlobalSettings
  /** The host that retries its chats whose agent is down. */
  hostScope: SettingsHostScope
  forceVisible: boolean
}

export function NativeChatAutoResurrectSetting({
  entry,
  settings,
  hostScope,
  forceVisible
}: NativeChatAutoResurrectSettingProps): React.JSX.Element {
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
        settingKey="nativeChatAutoResurrect"
        label={entry.title}
        description={entry.description}
        ariaLabel={t(
          'components.settings.nativeChat.autoResurrectToggleLabel',
          'Toggle bringing back stopped chats'
        )}
      />
    </SearchableSetting>
  )
}
