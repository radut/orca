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
import { useTranslate } from '@/i18n/use-translate'
import { scheduledSendTimeRefusal } from '../../../../../shared/agent-session/requests/agent-session-scheduled-send'
import {
  formatNativeChatSendLaterTime,
  nativeChatSendLaterInputBounds,
  nativeChatSendLaterInputValue,
  nativeChatSendLaterTimeZone,
  readNativeChatSendLaterInput
} from './native-chat-send-later-time'

/** Picks an exact local date and time; the confirm answers with an error to show, or null. */
export function NativeChatSendLaterDialog({
  open,
  initialAt,
  confirmLabel,
  onConfirm,
  onClose
}: {
  open: boolean
  /** Opens on this time; 0 or a past time opens an hour from now. */
  initialAt: number
  confirmLabel: string
  onConfirm: (at: number) => Promise<string | null> | string | null
  onClose: () => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      {open ? (
        <SendLaterForm
          initialAt={initialAt}
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          onClose={onClose}
        />
      ) : null}
    </Dialog>
  )
}

function SendLaterForm({
  initialAt,
  confirmLabel,
  onConfirm,
  onClose
}: {
  initialAt: number
  confirmLabel: string
  onConfirm: (at: number) => Promise<string | null> | string | null
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const inputId = useId()
  // Read once on open; the host checks the time again when it takes the message.
  const [now] = useState(Date.now)
  const [value, setValue] = useState(() =>
    nativeChatSendLaterInputValue(initialAt > now ? initialAt : now + 60 * 60_000)
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bounds = nativeChatSendLaterInputBounds(now)
  const at = readNativeChatSendLaterInput(value)
  const refusal = at === null ? 'past' : scheduledSendTimeRefusal(at, now)
  const confirm = async (): Promise<void> => {
    if (at === null || refusal) {
      return
    }
    setBusy(true)
    setError(null)
    const failure = await onConfirm(at)
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    onClose()
  }
  return (
    <DialogContent size="form" busy={busy}>
      <DialogHeader>
        <DialogTitle>{t('components.native-chat.sendLater.dialogTitle', 'Send later')}</DialogTitle>
        <DialogDescription size="compact">
          {t(
            'components.native-chat.sendLater.dialogDescription',
            'Orca keeps the message and sends it to this chat at that time, after any turn that is running then.'
          )}
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid gap-1.5"
        onSubmit={(event) => {
          event.preventDefault()
          void confirm()
        }}
      >
        <Label htmlFor={inputId}>
          {t('components.native-chat.sendLater.dateTime', 'Date and time')}
        </Label>
        <Input
          id={inputId}
          type="datetime-local"
          value={value}
          min={bounds.min}
          max={bounds.max}
          aria-invalid={value !== '' && refusal !== null}
          onChange={(event) => setValue(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          {at !== null && !refusal
            ? t('components.native-chat.sendLater.sendsAt', 'Sends {{time}}', {
                time: formatNativeChatSendLaterTime(at)
              })
            : refusal === 'tooFar'
              ? t('components.native-chat.sendLater.tooFar', 'Pick a time within the next year.')
              : t('components.native-chat.sendLater.pickFuture', 'Pick a time in the future.')}
        </p>
        <p className="text-xs text-muted-foreground">
          {t('components.native-chat.sendLater.timeZone', 'Time zone: {{zone}}', {
            zone: nativeChatSendLaterTimeZone()
          })}
        </p>
      </form>
      {error ? <DialogError>{error}</DialogError> : null}
      <DialogFooter>
        <DialogCancel />
        <Button disabled={busy || at === null || refusal !== null} onClick={() => void confirm()}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </DialogContent>
  )
}
