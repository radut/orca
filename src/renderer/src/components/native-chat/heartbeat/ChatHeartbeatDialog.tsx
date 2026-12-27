import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError } from '@/components/ui/dialog-parts'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import {
  setChatHeartbeat,
  useChatHeartbeat,
  type ChatHeartbeatChat
} from '@/runtime/native-chat/chat-heartbeat/chat-heartbeat-registry'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  CHAT_HEARTBEAT_DEFAULT_EVERY_MS,
  CHAT_HEARTBEAT_DEFAULT_MESSAGE,
  CHAT_HEARTBEAT_MAX_BEATS,
  formatChatHeartbeatInterval,
  parseChatHeartbeatInterval,
  type ChatHeartbeat,
  type ChatHeartbeatSetInput
} from '../../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'
import { errorMessage } from '../../../../../shared/errors/error-message'

// Module level: React Compiler can't lower try/catch inside a component.
async function applyHeartbeat(
  target: RuntimeClientTarget,
  input: ChatHeartbeatSetInput
): Promise<string | null> {
  try {
    await setChatHeartbeat(target, input)
    return null
  } catch (error) {
    return errorMessage(error)
  }
}

/** Every interval the agent sits idle, sends the message, until it reports done, hits the cap or is stopped. */
export function ChatHeartbeatDialog({
  chat,
  onClose
}: {
  chat: ChatHeartbeatChat | null
  onClose: () => void
}): React.JSX.Element {
  return (
    <Dialog open={chat !== null} onOpenChange={(open) => !open && onClose()}>
      {chat ? <ChatHeartbeatFormLoader chat={chat} onClose={onClose} /> : null}
    </Dialog>
  )
}

function ChatHeartbeatFormLoader({
  chat,
  onClose
}: {
  chat: ChatHeartbeatChat
  onClose: () => void
}): React.JSX.Element {
  const current = useChatHeartbeat(chat.target, chat.orcaSessionId)
  // Refill from the host's values when they arrive after the dialog opened.
  return (
    <ChatHeartbeatForm
      key={current ? 'current' : 'new'}
      chat={chat}
      current={current}
      onClose={onClose}
    />
  )
}

function ChatHeartbeatForm({
  chat,
  current,
  onClose
}: {
  chat: ChatHeartbeatChat
  current: ChatHeartbeat | null
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const everyId = useId()
  const messageId = useId()
  const maxId = useId()
  const [every, setEvery] = useState(() =>
    formatChatHeartbeatInterval(current?.everyMs ?? CHAT_HEARTBEAT_DEFAULT_EVERY_MS)
  )
  const [message, setMessage] = useState(current?.message ?? CHAT_HEARTBEAT_DEFAULT_MESSAGE)
  const [max, setMax] = useState(current?.maxBeats ? String(current.maxBeats) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const everyMs = parseChatHeartbeatInterval(every)
  const maxBeats = max.trim() === '' ? null : Number(max)
  const maxValid =
    maxBeats === null ||
    (Number.isInteger(maxBeats) && maxBeats >= 1 && maxBeats <= CHAT_HEARTBEAT_MAX_BEATS)
  const canSave = everyMs !== null && message.trim() !== '' && maxValid && !busy

  const run = async (input: ChatHeartbeatSetInput): Promise<void> => {
    setBusy(true)
    setError(null)
    const failure = await applyHeartbeat(chat.target, input)
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    onClose()
  }

  return (
    <DialogContent size="form">
      <DialogHeader>
        <DialogTitle>{t('components.native-chat.heartbeat.title', 'Heartbeat')}</DialogTitle>
        <DialogDescription size="compact">
          {t(
            'components.native-chat.heartbeat.description',
            'Each time the agent sits idle this long, Orca sends the message. A running turn, an open question or permission prompt, or someone typing skips the beat. The agent can stop it itself once its work is done.'
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor={everyId}>
          {t('components.native-chat.heartbeat.every', 'Every (idle)')}
        </Label>
        <Input
          id={everyId}
          value={every}
          placeholder={t('components.native-chat.heartbeat.everyPlaceholder', '10m')}
          aria-invalid={everyMs === null}
          onChange={(event) => setEvery(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={messageId}>
          {t('components.native-chat.heartbeat.message', 'Message')}
        </Label>
        <Textarea
          id={messageId}
          value={message}
          rows={3}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={maxId}>
          {t('components.native-chat.heartbeat.max', 'Max beats (blank for no limit)')}
        </Label>
        <Input
          id={maxId}
          value={max}
          inputMode="numeric"
          aria-invalid={!maxValid}
          onChange={(event) => setMax(event.target.value)}
        />
      </div>
      {current ? (
        <p className="text-xs text-muted-foreground">
          {current.maxBeats === null
            ? t('components.native-chat.heartbeat.sent', '{{count}} sent so far', {
                count: current.beats
              })
            : t('components.native-chat.heartbeat.sentOf', '{{count}} of {{max}} sent so far', {
                count: current.beats,
                max: current.maxBeats
              })}
        </p>
      ) : null}
      {error ? <DialogError>{error}</DialogError> : null}
      <DialogFooter>
        {current ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void run({ chat: chat.orcaSessionId, off: true })}
          >
            {t('components.native-chat.heartbeat.stop', 'Stop Heartbeat')}
          </Button>
        ) : null}
        <DialogCancel>{t('components.native-chat.heartbeat.cancel', 'Cancel')}</DialogCancel>
        <Button
          disabled={!canSave}
          onClick={() =>
            void run({
              chat: chat.orcaSessionId,
              everyMs: everyMs!,
              message: message.trim(),
              maxBeats
            })
          }
        >
          {current
            ? t('components.native-chat.heartbeat.save', 'Save')
            : t('components.native-chat.heartbeat.start', 'Start')}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
