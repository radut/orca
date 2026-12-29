import { useId, useState } from 'react'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import {
  normalizeSharedInstructions,
  SHARED_INSTRUCTIONS_CHAT_FOLDER_ONLY_AGENTS,
  SHARED_INSTRUCTIONS_MAX_LENGTH,
  SHARED_INSTRUCTIONS_TERMINAL_AGENTS
} from '../../../../../../shared/agent-instructions/shared-instructions'
import { tuiAgentDisplayName } from '../../../../../../shared/agent-launch/catalog/tui-agent-display-names'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import { useTranslate } from '@/i18n/use-translate'
import { getIntlLocale } from '@/i18n/i18n'
import { uiNumberFormat } from '@/i18n/ui-intl-formatters'
import { Button } from '../../../ui/button'
import { Label } from '../../../ui/label'
import { Textarea } from '../../../ui/textarea'
import { SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import type { SettingsHostScope } from '../../../../runtime/hosts/selection/settings-host-scope'
import {
  getHostSettingUnsupportedNote,
  getHostSettingUpdateFailedMessage,
  useHostSetting,
  useSettingsHostLabel
} from '../../host-scope/use-host-setting'
import {
  getSharedInstructionsDescription,
  getSharedInstructionsSearchKeywords,
  getSharedInstructionsTitle,
  SHARED_INSTRUCTIONS_SEARCH_ENTRY_ID
} from './shared-instructions-copy'

const COUNT_FORMAT: Intl.NumberFormatOptions = {}

const names = (agents: readonly TuiAgent[]): string =>
  new Intl.ListFormat(getIntlLocale(), { type: 'conjunction' }).format(
    agents.map((agent) => tuiAgentDisplayName(agent) ?? agent)
  )

/** The host owner's standing instructions, saved on the host the Settings picker names. */
export function SharedInstructionsSetting({
  settings,
  updateSettings,
  hostScope
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => Promise<void> | void
  hostScope: SettingsHostScope
}): React.JSX.Element {
  const t = useTranslate()
  const textId = useId()
  const hostLabel = useSettingsHostLabel(hostScope.target)
  const hostArgs = {
    owner: hostScope.target,
    available: hostScope.available,
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getHostSettingUpdateFailedMessage(hostLabel, t)
  }
  const enabled = useHostSetting({ ...hostArgs, settingKey: 'sharedInstructionsEnabled' })
  const text = useHostSetting({ ...hostArgs, settingKey: 'sharedInstructions' })
  const forBots = useHostSetting({ ...hostArgs, settingKey: 'sharedInstructionsForBots' })
  const states = [enabled, text, forBots]
  const unsupported = states.some((s) => s.setting.state === 'unsupported' || s.readOnly)
  const ready =
    hostScope.available && !unsupported && states.every((s) => s.setting.state === 'ready')
  const saved = text.setting.state === 'ready' ? text.setting.value : ''
  const on = enabled.setting.state === 'ready' ? enabled.setting.value : true
  const bots = forBots.setting.state === 'ready' ? forBots.setting.value : true
  // Null while the box shows what the host has saved.
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // What the last Save sent; the box shows the host's copy again once the host has it.
  const [sent, setSent] = useState<string | null>(null)
  const shown = draft ?? saved
  const dirty = draft !== null && normalizeSharedInstructions(draft) !== saved
  // The host now has what the last Save sent: show its copy again.
  if (sent !== null && sent === saved && !saving) {
    setDraft(null)
    setSent(null)
  }

  const save = (): void => {
    if (draft === null) {
      return
    }
    const next = normalizeSharedInstructions(draft)
    setSent(next)
    setSaving(true)
    void text.update(next).finally(() => setSaving(false))
  }

  return (
    <SearchableSetting
      id={SHARED_INSTRUCTIONS_SEARCH_ENTRY_ID}
      title={getSharedInstructionsTitle(t)}
      description={getSharedInstructionsDescription(t)}
      keywords={getSharedInstructionsSearchKeywords()}
    >
      <SettingsGroup
        title={getSharedInstructionsTitle(t)}
        description={
          unsupported
            ? getHostSettingUnsupportedNote(hostLabel, t)
            : getSharedInstructionsDescription(t)
        }
      >
        <SettingsSwitchRow
          label={t('settings.agents.sharedInstructions.enabled', 'Use standing instructions')}
          description={t(
            'settings.agents.sharedInstructions.enabledDescription',
            'Applies to new sessions. Chats and terminals already open keep what they started with.'
          )}
          checked={on}
          disabled={!ready}
          onChange={() => void enabled.update(!on)}
        />
        <div data-settings-row="" className="space-y-2 py-3">
          <Label htmlFor={textId}>
            {t('settings.agents.sharedInstructions.textLabel', 'Instructions')}
          </Label>
          <Textarea
            id={textId}
            value={shown}
            maxLength={SHARED_INSTRUCTIONS_MAX_LENGTH}
            disabled={!ready}
            rows={6}
            spellCheck
            placeholder={t(
              'settings.agents.sharedInstructions.placeholder',
              'Answer briefly.\nNever push without asking.'
            )}
            onChange={(event) => {
              setSent(null)
              setDraft(event.target.value)
            }}
            className="min-h-28"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-settings-detail text-muted-foreground tabular-nums">
              {t('settings.agents.sharedInstructions.count', '{{length}} / {{max}} characters', {
                length: uiNumberFormat(COUNT_FORMAT).format(shown.length),
                max: uiNumberFormat(COUNT_FORMAT).format(SHARED_INSTRUCTIONS_MAX_LENGTH)
              })}
            </span>
            <div className="flex items-center gap-2">
              {dirty ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={saving}
                  onClick={() => setDraft(null)}
                >
                  {t('settings.agents.sharedInstructions.discard', 'Discard')}
                </Button>
              ) : null}
              <Button type="button" size="sm" disabled={!ready || !dirty || saving} onClick={save}>
                {t('settings.agents.sharedInstructions.save', 'Save')}
              </Button>
            </div>
          </div>
        </div>
        <SettingsSwitchRow
          label={t('settings.agents.sharedInstructions.forBots', 'Also use for bots and workers')}
          description={t(
            'settings.agents.sharedInstructions.forBotsDescription',
            'Bots and orchestration workers get them after their own instructions, which stay as they are. Automation runs get them like any new session.'
          )}
          checked={bots}
          disabled={!ready || !on}
          onChange={() => void forBots.update(!bots)}
        />
        <p data-settings-row="" className="py-3 text-settings-detail text-muted-foreground">
          {t(
            'settings.agents.sharedInstructions.reach',
            'Passed through each agent’s own launch options, never written into your files or the project. Chats with {{folderOnly}} or a custom agent don’t get them: those agents read instructions only from files in the project. In a terminal, {{terminal}} get them when this host plans the launch (new workspaces, the phone, the CLI, workers and automations), not from a new desktop tab, over SSH or inside WSL, nor when the agent’s arguments set their own system prompt.',
            {
              folderOnly: names(SHARED_INSTRUCTIONS_CHAT_FOLDER_ONLY_AGENTS),
              terminal: names(SHARED_INSTRUCTIONS_TERMINAL_AGENTS)
            }
          )}
        </p>
      </SettingsGroup>
    </SearchableSetting>
  )
}
