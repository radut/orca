import { useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import {
  getLiveSessionResumePrompt,
  settleLiveSessionResume,
  subscribeLiveSessionResumePrompt
} from './live-session-resume-prompt'

export default function LiveSessionResumeDialogSurface(): React.JSX.Element {
  const t = useTranslate()
  const goRef = useRef<HTMLButtonElement>(null)
  const prompt = useSyncExternalStore(
    subscribeLiveSessionResumePrompt,
    getLiveSessionResumePrompt,
    getLiveSessionResumePrompt
  )
  // Keep the last copy through the close animation.
  const [shown, setShown] = useState(prompt)
  if (prompt && prompt !== shown) {
    setShown(prompt)
  }
  return (
    <Dialog
      open={prompt !== null}
      onOpenChange={(open) => {
        if (!open) {
          settleLiveSessionResume('cancel')
        }
      }}
    >
      <DialogContent
        size="form"
        onOpenAutoFocus={(event) => {
          // Enter must take the safe path, never the first (risky) button.
          event.preventDefault()
          goRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {t('components.liveSessionResume.title', 'This session is open in {{place}}', {
              place: shown?.place ?? ''
            })}
          </DialogTitle>
          <DialogDescription size="compact">
            {t(
              'components.liveSessionResume.description',
              '{{agent}} is still running it there. Resuming it a second time can corrupt the conversation.',
              { agent: shown?.agentLabel ?? '' }
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => settleLiveSessionResume('resume')}
          >
            {t('components.liveSessionResume.resumeAnyway', 'Resume anyway')}
          </Button>
          {shown?.canFork ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => settleLiveSessionResume('fork')}
            >
              {t('components.liveSessionResume.fork', 'Fork instead')}
            </Button>
          ) : null}
          <Button ref={goRef} type="button" size="sm" onClick={() => settleLiveSessionResume('go')}>
            {t('components.liveSessionResume.goTo', 'Go to it')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
