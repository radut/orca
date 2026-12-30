import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import type { SettingsHostScope } from '../../../runtime/hosts/selection/settings-host-scope'
import { NativeChatHostSwitchSetting } from './NativeChatHostSwitchSetting'
import type { getChatBehaviorEntriesByKey } from './chat-behavior-search'

type NativeChatResumeOnRestartSettingProps = {
  entry: ReturnType<typeof getChatBehaviorEntriesByKey>['resumeOnRestart']
  settings: GlobalSettings
  hostScope: SettingsHostScope
  forceVisible: boolean
}

/** Whether chats that were working when Orca quit resume their work on the next start. */
export function NativeChatResumeOnRestartSetting({
  entry,
  settings,
  hostScope,
  forceVisible
}: NativeChatResumeOnRestartSettingProps): React.JSX.Element {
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
        settingKey="nativeChatResumeWorkOnRestart"
        label={entry.title}
        description={entry.description}
        ariaLabel={t(
          'auto.components.settings.ExperimentalPane.nativeChat.resumeToggleLabel',
          'Toggle automatic resume after a restart'
        )}
      />
    </SearchableSetting>
  )
}
