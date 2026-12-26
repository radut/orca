import { MobileSwitch } from '../components/controls/MobileSwitch'
import { ListRow } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { SettingsSection } from './settings-screen-frame'
import type { HostChatSettingKey, HostChatSettings } from './host-chat-settings-model'

type Write = <K extends HostChatSettingKey>(key: K, value: HostChatSettings[K]) => Promise<void>

export type SharedInstructionsState = { enabled: boolean; text: string; forBots: boolean }

/** Null for a host older than these settings, which hides the rows. */
export function sharedInstructionsState(
  settings: HostChatSettings | null
): SharedInstructionsState | null {
  const enabled = settings?.sharedInstructionsEnabled
  const text = settings?.sharedInstructions
  const forBots = settings?.sharedInstructionsForBots
  return enabled === undefined || text === undefined || forBots === undefined
    ? null
    : { enabled, text, forBots }
}

/** The host owner's standing instructions, as desktop Settings > Agents shows them. */
export function HostSharedInstructionsRows({
  state,
  write,
  onEdit
}: {
  state: SharedInstructionsState
  write: Write
  onEdit: () => void
}) {
  const t = useMobileTranslation()
  const title = t('settings.hostAgentBehavior.sharedInstructionsTitle', 'Standing instructions')
  const botsTitle = t(
    'settings.hostAgentBehavior.sharedInstructionsForBots',
    'Also use for bots and workers'
  )
  const firstLine = state.text.split('\n')[0] ?? ''
  return (
    <SettingsSection
      title={title}
      footer={t(
        'settings.hostAgentBehavior.sharedInstructionsFooter',
        "Every new agent session on this host gets these. They add to the project's and your own instruction files; where they conflict, the project's rules win. Agents that read instructions only from project files don't get them."
      )}
    >
      <ListRow
        title={t(
          'settings.hostAgentBehavior.sharedInstructionsEnabled',
          'Use standing instructions'
        )}
        accessory={
          <MobileSwitch
            accessibilityLabel={title}
            value={state.enabled}
            onValueChange={(next) => void write('sharedInstructionsEnabled', next)}
            testID="host-agent-shared-instructions"
          />
        }
      />
      <ListRow
        title={t('settings.hostAgentBehavior.sharedInstructionsText', 'Instructions')}
        value={firstLine || t('settings.hostAgentBehavior.sharedInstructionsEmpty', 'None')}
        navigates
        onPress={onEdit}
        testID="host-agent-shared-instructions-text"
      />
      <ListRow
        title={botsTitle}
        accessory={
          <MobileSwitch
            accessibilityLabel={botsTitle}
            value={state.forBots}
            disabled={!state.enabled}
            onValueChange={(next) => void write('sharedInstructionsForBots', next)}
            testID="host-agent-shared-instructions-bots"
          />
        }
      />
    </SettingsSection>
  )
}
