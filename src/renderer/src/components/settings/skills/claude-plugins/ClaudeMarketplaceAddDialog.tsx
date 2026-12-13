import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'

export function ClaudeMarketplaceAddDialog({
  open,
  busy,
  error,
  onOpenChange,
  onAdd
}: {
  open: boolean
  busy: boolean
  error: string | null
  onOpenChange: (open: boolean) => void
  onAdd: (source: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [source, setSource] = useState('')
  const trimmed = source.trim()
  const submit = (): void => {
    if (trimmed && !busy) {
      onAdd(trimmed)
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) {
          setSource('')
          onOpenChange(next)
        }
      }}
    >
      <DialogContent size="form" surface="security" busy={busy}>
        <DialogHeader>
          <DialogTitle>
            {t('settings.claudePlugins.addMarketplaceTitle', 'Add a marketplace')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'settings.claudePlugins.addMarketplaceDescription',
              'A GitHub repository (owner/repo), a git or https URL, or a folder on this host. Its plugins can then be installed.'
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <Input
            autoFocus
            value={source}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            onChange={(event) => setSource(event.target.value)}
            placeholder={t('settings.claudePlugins.marketplaceSourcePlaceholder', 'owner/repo')}
            aria-label={t('settings.claudePlugins.marketplaceSource', 'Marketplace source')}
          />
        </form>
        {error ? (
          <p role="alert" className="text-sm whitespace-pre-wrap text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
            {t('settings.claudePlugins.cancel', 'Cancel')}
          </Button>
          <Button disabled={!trimmed || busy} onClick={submit}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {t('settings.claudePlugins.add', 'Add')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
