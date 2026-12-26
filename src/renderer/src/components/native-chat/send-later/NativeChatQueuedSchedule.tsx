import { CalendarClock } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  readScheduledSendHold,
  type ScheduledSendHold
} from '../../../../../shared/agent-session/requests/agent-session-scheduled-send'
import type { QueuedMessageCard } from '../../../../../shared/agent-session/view/structured-agent-session-queued-cards'
import { QueuedMessageRowTool } from '../queue/NativeChatQueuedMessageRowTools'
import { readMemoryHold } from '../../../../../shared/agent-session/requests/agent-session-memory-hold'
import { formatNativeChatSendLaterTime } from './native-chat-send-later-time'

/** The time a card is set to send at, which the host carries in its hold reason. */
export function queuedMessageCardSchedule(
  card: Pick<QueuedMessageCard, 'pausedReason'>
): ScheduledSendHold | null {
  return readScheduledSendHold(card.pausedReason)
}

/** A card set for later reads when it sends, or that its time passed unsent; one held for memory
 *  says it waits for the host to free memory. */
export function queuedMessageScheduleCaption(
  card: Pick<QueuedMessageCard, 'pausedReason' | 'hold'>,
  t: Translate = translate
): string | null {
  if (card.hold === 'paused' && readMemoryHold(card.pausedReason)) {
    return t(
      'components.native-chat.memoryHold.waiting',
      'Waiting for memory — Orca sends it once this computer has memory to spare'
    )
  }
  const hold = queuedMessageCardSchedule(card)
  if (!hold || (card.hold !== 'paused' && card.hold !== 'sending')) {
    return null
  }
  const time = formatNativeChatSendLaterTime(hold.at)
  return hold.missed
    ? t(
        'components.native-chat.sendLater.missed',
        'Not sent — Orca was off or the chat was closed at {{time}}',
        { time }
      )
    : t('components.native-chat.sendLater.sends', 'Sends {{time}}', { time })
}

/** Change time is offered on a held card set for later, never one still on its way. */
export function queuedCardReschedule(
  card: Pick<QueuedMessageCard, 'pausedReason' | 'hold'>,
  onReschedule: (() => void) | undefined
): (() => void) | undefined {
  return card.hold === 'paused' && queuedMessageCardSchedule(card) ? onReschedule : undefined
}

export function NativeChatQueuedRescheduleTool({
  busy,
  onClick
}: {
  busy: boolean
  onClick: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <QueuedMessageRowTool
      label={t('components.native-chat.sendLater.changeTime', 'Change time')}
      disabled={busy}
      onClick={onClick}
    >
      <CalendarClock className="size-3.5" />
    </QueuedMessageRowTool>
  )
}
