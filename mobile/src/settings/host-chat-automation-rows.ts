import type { PickerOption } from '../components/sheets/PickerModal'
import type { Translate } from '../i18n/mobile-i18n'
import { RUN_SESSION_CLOSE_CHOICES } from '../../../src/shared/automations/history/automation-run-session'
import type { HostChatAutomationKey } from './host-chat-settings-model'

const MINUTES_PER_DAY = 24 * 60

/** A run-session timeout; 0 is Never, as on the desktop. */
export function runSessionCloseLabel(minutes: number, t: Translate): string {
  if (minutes === 0) {
    return t('settings.hostChatSettings.idleStopNever', 'Never')
  }
  if (minutes % MINUTES_PER_DAY === 0) {
    const count = minutes / MINUTES_PER_DAY
    return count === 1
      ? t('settings.hostChatSettings.days_one', '{{count}} day', { count })
      : t('settings.hostChatSettings.days_other', '{{count}} days', { count })
  }
  if (minutes % 60 === 0) {
    const count = minutes / 60
    return count === 1
      ? t('settings.hostChatSettings.hours_one', '{{count}} hour', { count })
      : t('settings.hostChatSettings.hours_other', '{{count}} hours', { count })
  }
  return minutes === 1
    ? t('settings.hostChatSettings.minutes_one', '{{count}} minute', { count: minutes })
    : t('settings.hostChatSettings.minutes_other', '{{count}} minutes', { count: minutes })
}

export function runSessionCloseOptions(
  current: number | undefined,
  t: Translate
): PickerOption<string>[] {
  // Keep a hand-edited value selectable rather than showing no pick.
  const choices: readonly number[] =
    current === undefined || RUN_SESSION_CLOSE_CHOICES.some((choice) => choice === current)
      ? RUN_SESSION_CLOSE_CHOICES
      : [current, ...RUN_SESSION_CLOSE_CHOICES]
  return choices.map((minutes) => ({
    value: String(minutes),
    label: runSessionCloseLabel(minutes, t)
  }))
}

export function automationRowCopy(
  key: HostChatAutomationKey,
  t: Translate
): { title: string; subtitle: string } {
  return key === 'automationRunIdleCloseMinutes'
    ? {
        title: t('settings.hostChatSettings.automationIdleCloseTitle', 'Close when idle for'),
        subtitle: t(
          'settings.hostChatSettings.automationIdleCloseDescription',
          'The agent finished its turn and nothing is pending.'
        )
      }
    : {
        title: t(
          'settings.hostChatSettings.automationWaitingCloseTitle',
          'Close when waiting for you for'
        ),
        subtitle: t(
          'settings.hostChatSettings.automationWaitingCloseDescription',
          'The agent is blocked on you: a permission prompt or a question.'
        )
      }
}
