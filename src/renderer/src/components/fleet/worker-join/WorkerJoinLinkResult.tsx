import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import QRCodeBrowser from 'qrcode/lib/browser'
import { Copy, QrCode } from 'lucide-react'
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
import type { WorkerJoinLinkCreateResult } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import {
  WORKER_JOIN_COMMAND,
  joinLinkStateLabel,
  maskWorkerJoinLink
} from '../../../../../shared/orchestration/fleet-dashboard/worker-join-display'
import { copyText } from './worker-join-labels'

/** The minted link, shown once: masked on screen, copied or scanned, never kept after close. */
export function WorkerJoinLinkResult({
  result,
  onClose
}: {
  result: WorkerJoinLinkCreateResult
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [qr, setQr] = useState<string | null>(null)
  const [showQr, setShowQr] = useState(false)
  const [mintedAtMs] = useState(() => Date.now())
  useEffect(() => {
    if (!showQr) {
      return
    }
    let cancelled = false
    void QRCodeBrowser.toDataURL(result.link, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 232
    }).then(
      (url) => {
        if (!cancelled) {
          setQr(url)
        }
      },
      () => {
        if (!cancelled) {
          setQr(null)
        }
      }
    )
    return () => {
      cancelled = true
    }
  }, [result.link, showQr])
  const copy = (text: string, done: string): void => {
    void copyText(text).then((ok) =>
      ok
        ? toast.success(done)
        : toast.error(t('fleet.join.copyFailed', 'Could not reach the clipboard.'))
    )
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('fleet.join.result.title', 'Worker join link')}</DialogTitle>
          <DialogDescription>
            {t(
              'fleet.join.result.description',
              'Shown only now. Copy it, then on the machine run the command below and paste the link.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-xs" data-fleet-join-link-masked>
              {maskWorkerJoinLink(result.link)}
            </code>
            <Button
              size="xs"
              variant="outline"
              onClick={() => copy(result.link, t('fleet.join.copied', 'Join link copied'))}
            >
              <Copy className="size-3.5" />
              {t('fleet.join.copy', 'Copy link')}
            </Button>
          </div>
          <div className="grid gap-1">
            <span className="text-xs text-muted-foreground">
              {t('fleet.join.result.command', 'On the machine (reads the link from stdin):')}
            </span>
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-2 py-1.5">
              <code className="min-w-0 flex-1 truncate font-mono text-xs">
                {WORKER_JOIN_COMMAND}
              </code>
              <Button
                size="xs"
                variant="ghost"
                aria-label={t('fleet.join.copyCommand', 'Copy command')}
                onClick={() =>
                  copy(WORKER_JOIN_COMMAND, t('fleet.join.commandCopied', 'Command copied'))
                }
              >
                <Copy className="size-3.5" />
              </Button>
            </div>
            <span className="text-xs text-muted-foreground">
              {t(
                'fleet.join.result.paste',
                'Paste the link, press Enter, then Ctrl+D. The link never goes on the command line.'
              )}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {joinLinkStateLabel(t, result.summary, mintedAtMs)}
          </p>
          {showQr ? (
            qr ? (
              <img
                src={qr}
                alt={t('fleet.join.qrAlt', 'QR code of the worker join link')}
                className="mx-auto size-[232px] rounded-md"
              />
            ) : null
          ) : (
            <Button variant="outline" size="sm" onClick={() => setShowQr(true)}>
              <QrCode className="size-3.5" />
              {t('fleet.join.showQr', 'Show QR code')}
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t('fleet.join.done', 'Done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
