import { useContext, useEffect, useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogCancel, DialogError } from '@/components/ui/dialog-parts'
import { WorkerDockStartContext } from './worker-dock-move'

/** The Workers panel's "New worker": asks what it should do, then starts it as this chat on this
 *  computer, or on a pod of a configured pool. */
export function WorkerDockNewWorker() {
  const t = useTranslate()
  const starter = useContext(WorkerDockStartContext)
  const [open, setOpen] = useState(false)
  if (!starter) {
    return null
  }
  return (
    <>
      <Button variant="ghost" size="xs" className="shrink-0" onClick={() => setOpen(true)}>
        <Plus className="size-3" />
        {t('components.native-chat.workerDock.newWorker', 'New worker')}
      </Button>
      {open ? <WorkerDockNewWorkerDialog onClose={() => setOpen(false)} /> : null}
    </>
  )
}

export function WorkerDockNewWorkerDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslate()
  const starter = useContext(WorkerDockStartContext)
  const specId = useId()
  const [spec, setSpec] = useState('')
  const [pools, setPools] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    void starter?.loadPools().then(
      (names) => {
        if (live) {
          setPools(names)
        }
      },
      () => undefined
    )
    return () => {
      live = false
    }
  }, [starter])
  const run = (pool: string | null) => {
    if (!starter || busy || !spec.trim()) {
      return
    }
    setBusy(true)
    setError(null)
    starter.start(spec.trim(), pool).then(onClose, (value: unknown) => {
      setBusy(false)
      setError(value instanceof Error ? value.message : String(value))
    })
  }
  const ready = spec.trim().length > 0 && !busy
  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent size="compact">
        <DialogHeader>
          <DialogTitle>
            {t('components.native-chat.workerDock.newWorkerTitle', 'New worker')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'components.native-chat.workerDock.newWorkerHint',
              'It starts as a worker of this chat and reports back here.'
            )}
          </DialogDescription>
        </DialogHeader>
        <label htmlFor={specId} className="sr-only">
          {t('components.native-chat.workerDock.newWorkerTask', 'What should it do?')}
        </label>
        <Textarea
          id={specId}
          autoFocus
          rows={4}
          value={spec}
          placeholder={t('components.native-chat.workerDock.newWorkerTask', 'What should it do?')}
          onChange={(event) => setSpec(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              run(null)
            }
          }}
        />
        {error ? <DialogError>{error}</DialogError> : null}
        <DialogFooter className="flex-wrap">
          <DialogCancel onClick={onClose}>
            {t('components.native-chat.workerDock.newWorkerCancel', 'Cancel')}
          </DialogCancel>
          {pools.map((pool) => (
            <Button
              key={pool}
              type="button"
              size="sm"
              variant="outline"
              disabled={!ready}
              onClick={() => run(pool)}
            >
              {t(
                'components.native-chat.workerDock.newWorkerInPool',
                'New worker in pool {{pool}}',
                {
                  pool
                }
              )}
            </Button>
          ))}
          <Button type="button" size="sm" disabled={!ready} onClick={() => run(null)}>
            {busy
              ? t('components.native-chat.workerDock.newWorkerStarting', 'Starting…')
              : t('components.native-chat.workerDock.newWorkerHere', 'New worker on this computer')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
