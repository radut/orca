import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import type { SettingsHostScope } from '../../../runtime/hosts/selection/settings-host-scope'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getChatBehaviorEntriesByKey } from './chat-behavior-search'
import { NativeChatHostSwitchSetting } from './NativeChatHostSwitchSetting'
import { NativeChatUsageLimitHandOffSetting } from './NativeChatUsageLimitHandOffSetting'

/** What a chat does when it stops on a usage limit: continue at the reset, or go on with another agent. */
export function NativeChatUsageLimitSettings({
  settings,
  updateSettings,
  hostScope,
  forceVisible,
  hostContinuesUsageLimits
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  hostScope: SettingsHostScope
  forceVisible: boolean
  hostContinuesUsageLimits: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const entries = getChatBehaviorEntriesByKey()
  // Only force-on locally; older remote hosts may still treat switching and auto-continue separately.
  const automaticSwitchingOn =
    hostScope.target.kind === 'local' && settings.automaticAccountSwitching === true
  return (
    <>
      {hostContinuesUsageLimits ? (
        <SearchableSetting
          {...entries.autoContinueAfterUsageLimit}
          id={entries.autoContinueAfterUsageLimit.targetSectionId}
          forceVisible={forceVisible}
          className="max-w-none"
        >
          {automaticSwitchingOn ? (
            <SettingsSwitchRow
              label={entries.autoContinueAfterUsageLimit.title}
              description={t(
                'components.settings.nativeChat.usageLimitContinueForcedBySwitching',
                'Always on while Switch accounts automatically is on.'
              )}
              checked
              disabled
              ariaLabel={entries.autoContinueAfterUsageLimit.title}
              onChange={() => {}}
            />
          ) : (
            <NativeChatHostSwitchSetting
              settings={settings}
              hostScope={hostScope}
              settingKey="nativeChatAutoContinueAfterUsageLimit"
              label={entries.autoContinueAfterUsageLimit.title}
              description={entries.autoContinueAfterUsageLimit.description}
              ariaLabel={t(
                'components.settings.nativeChat.usageLimitContinueToggleLabel',
                'Toggle continuing chats when a usage limit resets'
              )}
            />
          )}
        </SearchableSetting>
      ) : null}
      <SearchableSetting
        {...entries.usageLimitHandOff}
        id={entries.usageLimitHandOff.targetSectionId}
        forceVisible={forceVisible}
        className="max-w-none"
      >
        <NativeChatUsageLimitHandOffSetting
          settings={settings}
          updateSettings={updateSettings}
          hostScope={hostScope}
          title={entries.usageLimitHandOff.title}
          description={entries.usageLimitHandOff.description}
        />
      </SearchableSetting>
    </>
  )
}
