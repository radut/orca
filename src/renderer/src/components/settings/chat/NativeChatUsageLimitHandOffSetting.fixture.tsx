import { defineFixture } from '../../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { LOCAL_SETTINGS_HOST_SCOPE } from '../../../runtime/hosts/selection/settings-host-scope'
import { getChatBehaviorEntriesByKey } from './chat-behavior-search'
import { NativeChatUsageLimitHandOffSetting } from './NativeChatUsageLimitHandOffSetting'

function Preview(): React.JSX.Element | null {
  const settings = useAppStoreKey('settings')
  const entry = getChatBehaviorEntriesByKey().usageLimitHandOff
  return settings ? (
    <NativeChatUsageLimitHandOffSetting
      settings={settings}
      updateSettings={appStoreActions.updateSettings}
      hostScope={LOCAL_SETTINGS_HOST_SCOPE}
      title={entry.title}
      description={entry.description}
    />
  ) : null
}

export const off = defineFixture({ width: 720, render: () => <Preview /> })

export const ordered = defineFixture({
  width: 720,
  store: {
    settings: {
      ...getDefaultSettings('/home'),
      nativeChatUsageLimitHandOffAgents: ['codex', 'gemini']
    }
  },
  render: () => <Preview />
})
