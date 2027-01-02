import type { AgentSessionResurrection } from '../../../../../src/shared/agent-session/lifecycle/agent-session-resurrection'
import type { Translate } from '../../../i18n/mobile-i18n'
import { formatEventTime } from '../../../i18n/event-time-format'
import type { MobileNativeChatCardAction } from '../transcript/kit/MobileNativeChatCardButton'
import type { MobileNativeChatResurrection } from './use-mobile-native-chat-resurrection'

export function mobileNativeChatResurrectionReasonText(
  t: Translate,
  reason: AgentSessionResurrection['reason'],
  agent: string
): string {
  switch (reason) {
    case 'exited':
      return t('chat.resurrection.reasonExited', '{{agent}} stopped unexpectedly.', { agent })
    case 'startStopped':
      return t(
        'chat.resurrection.reasonStartStopped',
        '{{agent}} took too long to start, so Orca stopped it.',
        { agent }
      )
    case 'startFailed':
      return t('chat.resurrection.reasonStartFailed', "{{agent}} couldn't start.", { agent })
  }
}

/** The last and next try, then the last tap's result, as one line. */
export function mobileNativeChatResurrectionNote(
  t: Translate,
  locale: string,
  view: MobileNativeChatResurrection,
  agentName: string | undefined
): string {
  const agent = agentName ?? t('chat.resurrection.theAgent', 'The agent')
  const { resurrection, result } = view
  const parts: string[] = []
  if (result) {
    parts.push(
      result === 'ok'
        ? t('chat.resurrection.resultOk', '{{agent}} is running again.', { agent })
        : t('chat.resurrection.resultFailed', "{{agent}} still couldn't start.", { agent })
    )
  }
  if (resurrection?.lastTryAt !== undefined) {
    parts.push(
      t('chat.resurrection.lastTry', 'Last try: {{time}}', {
        time: formatEventTime(resurrection.lastTryAt, locale)
      })
    )
  }
  if (resurrection) {
    parts.push(
      resurrection.trying
        ? t('chat.resurrection.trying', 'Trying to bring it back now…')
        : resurrection.nextTryAt !== undefined
          ? t('chat.resurrection.nextTry', 'Next automatic try: {{time}}', {
              time: formatEventTime(resurrection.nextTryAt, locale)
            })
          : t('chat.resurrection.noAutomaticTry', 'No automatic try is scheduled.')
    )
  }
  return parts.join(' · ')
}

export function mobileNativeChatResurrectAction(
  t: Translate,
  view: MobileNativeChatResurrection
): MobileNativeChatCardAction | null {
  if (!view.resurrection) {
    return null
  }
  return {
    label: t('chat.resurrection.resurrectNow', 'Resurrect now'),
    onPress: view.resurrectNow,
    pending: view.pending || view.resurrection.trying === true,
    accessibilityHint: t(
      'chat.resurrection.resurrectNowHint',
      'Starts the agent again on its host and resumes this chat.'
    )
  }
}

/** The Resurrect now button and its note, on the error row of a chat whose agent is down. */
export function mobileNativeChatResurrectionCard(
  t: Translate,
  locale: string,
  names: { resurrection?: MobileNativeChatResurrection | null; agentName?: string },
  cardId: string | undefined
): { action: MobileNativeChatCardAction | null; note: string } | null {
  const view = names.resurrection
  if (!view || cardId === undefined || view.rowId !== cardId) {
    return null
  }
  const note = mobileNativeChatResurrectionNote(t, locale, view, names.agentName)
  return { action: mobileNativeChatResurrectAction(t, view), note }
}
