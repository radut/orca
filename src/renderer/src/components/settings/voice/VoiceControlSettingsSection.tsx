import { useEffect, useState } from 'react'
import { useShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import type { VoiceSettings } from '#shared/speech/speech-types'
import type {
  OpenAiRealtimeVoice,
  VoiceControlAgentVoiceMode,
  VoiceControlSettings
} from '#shared/voice-control-types'
import { OPENAI_REALTIME_VOICES } from '#shared/voice-control-types'
import { getDefaultVoiceControlSettings } from '#shared/orca-profiles/constants'
import { Label } from '../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { Switch } from '../../ui/switch'
import { Textarea } from '../../ui/textarea'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

type VoiceControlSettingsSectionProps = {
  voiceSettings: VoiceSettings
  onUpdateVoiceSettings: (updates: Partial<VoiceSettings>) => void
}

const MAX_SESSION_MINUTE_OPTIONS = [0, 15, 30, 60, 120] as const
const IDLE_SUSPEND_MINUTE_OPTIONS = [0, 2, 5, 15] as const
const VOICE_SPEED_OPTIONS = [1, 1.25, 1.5] as const

function formatCoordinatorVoiceName(voice: OpenAiRealtimeVoice): string {
  return voice.slice(0, 1).toUpperCase() + voice.slice(1)
}

function maxSessionMinutesLabel(minutes: number): string {
  switch (minutes) {
    case 15:
      return translate('settings.voiceControl.durationFifteenMinutes', '15 minutes')
    case 30:
      return translate('settings.voiceControl.durationThirtyMinutes', '30 minutes')
    case 60:
      return translate('settings.voiceControl.durationOneHour', '1 hour')
    case 120:
      return translate('settings.voiceControl.durationTwoHours', '2 hours')
    default:
      return translate('settings.voiceControl.maxSessionUnlimited', 'Unlimited')
  }
}

function idleSuspendMinutesLabel(minutes: number): string {
  switch (minutes) {
    case 2:
      return translate('settings.voiceControl.durationTwoMinutes', '2 minutes')
    case 5:
      return translate('settings.voiceControl.durationFiveMinutes', '5 minutes')
    case 15:
      return translate('settings.voiceControl.durationFifteenMinutes', '15 minutes')
    default:
      return translate('settings.voiceControl.suspendWhenQuietOff', 'Off')
  }
}

function voiceSpeedLabel(speed: number): string {
  switch (speed) {
    case 1.25:
      return translate('settings.voiceControl.speechSpeedFaster', '1.25×')
    case 1.5:
      return translate('settings.voiceControl.speechSpeedFastest', '1.5×')
    default:
      return translate('settings.voiceControl.speechSpeedNormal', '1×')
  }
}

export function VoiceControlSettingsSection({
  voiceSettings,
  onUpdateVoiceSettings
}: VoiceControlSettingsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const control = voiceSettings.control ?? getDefaultVoiceControlSettings()
  const shortcutLabel = useShortcutLabel('voice.control')
  const [customInstructionsDraft, setCustomInstructionsDraft] = useState(control.customInstructions)
  useEffect(() => {
    setCustomInstructionsDraft(control.customInstructions)
  }, [control.customInstructions])

  const updateControl = (updates: Partial<VoiceControlSettings>): void => {
    onUpdateVoiceSettings({ control: { ...control, ...updates } })
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4 py-2">
        <div className="space-y-0.5">
          <Label>{t('settings.voiceControl.enable', 'Enable Full Voice Control')}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.enableDescription',
              'Press {{shortcut}} to start or stop. Talk to your agents hands-free with an open mic.',
              { shortcut: shortcutLabel }
            )}
          </p>
        </div>
        <Switch
          checked={control.enabled}
          aria-label={t('settings.voiceControl.enable', 'Enable Full Voice Control')}
          onCheckedChange={(enabled) => updateControl({ enabled })}
        />
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0 space-y-0.5">
          <Label>{t('settings.voiceControl.coordinatorVoice', 'Coordinator voice')}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.coordinatorVoiceDescription',
              'The voice the coordinator speaks with.'
            )}
          </p>
        </div>
        <Select
          value={control.coordinatorVoice}
          onValueChange={(value: OpenAiRealtimeVoice) => updateControl({ coordinatorVoice: value })}
        >
          <SelectTrigger
            size="sm"
            className="w-52 shrink-0"
            aria-label={t('settings.voiceControl.coordinatorVoice', 'Coordinator voice')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {OPENAI_REALTIME_VOICES.map((voice) => (
              <SelectItem key={voice} value={voice}>
                {formatCoordinatorVoiceName(voice)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0 space-y-0.5">
          <Label>{t('settings.voiceControl.speechSpeed', 'Speech speed')}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.speechSpeedDescription',
              'How fast the coordinator speaks. Applies to new sessions.'
            )}
          </p>
        </div>
        <Select
          value={String(control.voiceSpeed)}
          onValueChange={(value) => updateControl({ voiceSpeed: Number(value) })}
        >
          <SelectTrigger
            size="sm"
            className="w-52 shrink-0"
            aria-label={t('settings.voiceControl.speechSpeed', 'Speech speed')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {VOICE_SPEED_OPTIONS.map((speed) => (
              <SelectItem key={speed} value={String(speed)}>
                {voiceSpeedLabel(speed)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0 space-y-0.5">
          <Label>{t('settings.voiceControl.agentUpdates', 'Agent updates')}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.agentUpdatesDescription',
              "A session's voice is locked once the first reply plays, so agents can't sound different. Choose whether the coordinator names the reporting agent when relaying updates."
            )}
          </p>
        </div>
        <Select
          value={control.agentVoiceMode}
          onValueChange={(value: VoiceControlAgentVoiceMode) =>
            updateControl({ agentVoiceMode: value })
          }
        >
          <SelectTrigger
            size="sm"
            className="w-52 shrink-0"
            aria-label={t('settings.voiceControl.agentUpdates', 'Agent updates')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="per-agent">
              {t('settings.voiceControl.agentUpdatesNameAgent', 'Name the reporting agent')}
            </SelectItem>
            <SelectItem value="coordinator">
              {t(
                'settings.voiceControl.agentUpdatesWithoutNames',
                'Relay updates without naming agents'
              )}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0 space-y-0.5">
          <Label>{t('settings.voiceControl.maxSessionLength', 'Max session length')}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.maxSessionLengthDescription',
              'Voice control hangs up automatically at this limit. Choose Unlimited for no cap.'
            )}
          </p>
        </div>
        <Select
          value={String(control.maxSessionMinutes)}
          onValueChange={(value) => updateControl({ maxSessionMinutes: Number(value) })}
        >
          <SelectTrigger
            size="sm"
            className="w-52 shrink-0"
            aria-label={t('settings.voiceControl.maxSessionLength', 'Max session length')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MAX_SESSION_MINUTE_OPTIONS.map((minutes) => (
              <SelectItem key={minutes} value={String(minutes)}>
                {maxSessionMinutesLabel(minutes)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0 space-y-0.5">
          <Label>{t('settings.voiceControl.suspendWhenQuiet', 'Suspend when quiet')}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.suspendWhenQuietDescription',
              'Ends the session after this many minutes with no speech or tool activity. Realtime audio bills per connected minute, so a quiet session hangs up instead of idling.'
            )}
          </p>
        </div>
        <Select
          value={String(control.idleSuspendMinutes)}
          onValueChange={(value) => updateControl({ idleSuspendMinutes: Number(value) })}
        >
          <SelectTrigger
            size="sm"
            className="w-52 shrink-0"
            aria-label={t('settings.voiceControl.suspendWhenQuiet', 'Suspend when quiet')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {IDLE_SUSPEND_MINUTE_OPTIONS.map((minutes) => (
              <SelectItem key={minutes} value={String(minutes)}>
                {idleSuspendMinutesLabel(minutes)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center justify-between gap-4 py-2">
        <div className="min-w-0 space-y-0.5">
          <Label>
            {t('settings.voiceControl.streamOnlyWhenSpeaking', 'Only stream when I speak')}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.voiceControl.streamOnlyWhenSpeakingDescription',
              "A speech detector on this device opens the mic to the cloud only while you're talking — silence stays local and off the bill."
            )}
          </p>
        </div>
        <Switch
          checked={control.voiceGating}
          aria-label={t('settings.voiceControl.streamOnlyWhenSpeaking', 'Only stream when I speak')}
          onCheckedChange={(voiceGating) => updateControl({ voiceGating })}
        />
      </div>

      <div className="space-y-1.5 py-2">
        <Label htmlFor="settings-voice-control-custom-instructions">
          {t('settings.voiceControl.customInstructions', 'Custom instructions')}
        </Label>
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.voiceControl.customInstructionsDescription',
            'Persona and style notes for the control, appended to its built-in rules. Applies to new sessions.'
          )}
        </p>
        <Textarea
          id="settings-voice-control-custom-instructions"
          value={customInstructionsDraft}
          onChange={(event) => setCustomInstructionsDraft(event.target.value)}
          onBlur={() => updateControl({ customInstructions: customInstructionsDraft })}
          placeholder={t(
            'settings.voiceControl.customInstructionsPlaceholder',
            'Example: keep every answer to one sentence.'
          )}
          rows={3}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
        />
      </div>

      <p className="py-2 text-xs text-muted-foreground">
        {t(
          'settings.voiceControl.billingNote',
          'Realtime audio is billed per minute of session time.'
        )}
      </p>
    </>
  )
}
