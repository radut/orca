// Settings › Bots: this computer's default for how long finished run chats stay open, the same idle
// time Settings › Automations sets for every run session.
import { useId } from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { RUN_SESSION_CLOSE_CHOICES } from '../../../../../shared/automations/history/automation-run-session'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { LOCAL_SETTINGS_HOST_SCOPE } from '../host-scope/settings-host-scope'
import {
  getHostSettingUpdateFailedMessage,
  useHostSetting,
  useSettingsHostLabel
} from '../host-scope/use-host-setting'
import { botRunChatCloseLabel, botRunChatCloseTitle } from '../../bots/bot-run-chat-close-copy'
import { formatRunSessionMinutes } from '../../automations/run-session/run-session-close-format'

export function BotRunChatCloseDefaultSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const labelId = useId()
  // Bots on a server follow that server's own default, like its other host settings.
  const hostLabel = useSettingsHostLabel(LOCAL_SETTINGS_HOST_SCOPE.target)
  const { setting, update } = useHostSetting({
    owner: LOCAL_SETTINGS_HOST_SCOPE.target,
    settingKey: 'automationRunIdleCloseMinutes',
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getHostSettingUpdateFailedMessage(hostLabel, t)
  })
  const value = setting.state === 'ready' ? setting.value : null
  const overrides = useBots().flatMap((bot) =>
    bot.hostId === LOCAL_EXECUTION_HOST_ID && bot.runChatsCloseAfter
      ? [`${bot.name} (${botRunChatCloseLabel(bot.runChatsCloseAfter, t)})`]
      : []
  )
  return (
    <SettingsRow
      label={botRunChatCloseTitle(t)}
      labelId={labelId}
      description={
        <>
          {t(
            'bots.runChatClose.sharedDefaultDescription',
            'Closes finished chats from automations that start a new conversation each run, after the same idle time as other automation runs (Settings › Automations). Never closes Home Chats, chats linked to a thread, or handoff chats. History stays in Session History.'
          )}
          {overrides.length > 0 ? (
            <span className="mt-1 block">
              {t('bots.runChatClose.overriddenBy', 'Overridden by {{bots}}.', {
                bots: overrides.join(', ')
              })}
            </span>
          ) : null}
        </>
      }
      control={
        <Select
          value={value === null ? '' : String(value)}
          disabled={value === null}
          onValueChange={(next) => {
            const choice = RUN_SESSION_CLOSE_CHOICES.find((entry) => String(entry) === next)
            if (choice !== undefined) {
              void update(choice)
            }
          }}
        >
          <SelectTrigger size="sm" className="min-w-32" aria-labelledby={labelId}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RUN_SESSION_CLOSE_CHOICES.map((choice) => (
              <SelectItem key={choice} value={String(choice)}>
                {formatRunSessionMinutes(choice, t, intlLocale)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  )
}
