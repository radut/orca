import { HeartPulse } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  useChatHeartbeat,
  usePaneRuntimeTarget
} from '@/runtime/native-chat/chat-heartbeat/chat-heartbeat-registry'
import {
  formatChatHeartbeatInterval,
  type ChatHeartbeat
} from '../../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'

/** Marks a chat whose heartbeat is on, with its interval and count on hover. */
export function ChatHeartbeatBadge({
  heartbeat,
  className
}: {
  heartbeat: ChatHeartbeat
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const every = formatChatHeartbeatInterval(heartbeat.everyMs)
  const label =
    heartbeat.maxBeats === null
      ? t('components.native-chat.heartbeat.badge', 'Heartbeat every {{every}} · {{count}} sent', {
          every,
          count: heartbeat.beats
        })
      : t(
          'components.native-chat.heartbeat.badgeOf',
          'Heartbeat every {{every}} · {{count}} of {{max}} sent',
          { every, count: heartbeat.beats, max: heartbeat.maxBeats }
        )
  return (
    <span
      data-chat-heartbeat=""
      role="img"
      aria-label={label}
      title={label}
      className={cn('inline-flex shrink-0 text-muted-foreground', className)}
    >
      <HeartPulse className="size-3" aria-hidden />
    </span>
  )
}

/** The badge for an agent row, when its chat has a heartbeat on its host. */
export function AgentRowChatHeartbeatBadge({
  paneKey,
  worktreeId,
  orcaSessionId
}: {
  paneKey: string
  worktreeId: string
  orcaSessionId: string | null | undefined
}): React.JSX.Element | null {
  const heartbeat = useChatHeartbeat(usePaneRuntimeTarget(paneKey, worktreeId), orcaSessionId)
  return heartbeat ? <ChatHeartbeatBadge heartbeat={heartbeat} /> : null
}
