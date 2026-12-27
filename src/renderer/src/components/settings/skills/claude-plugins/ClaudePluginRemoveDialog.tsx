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
import { useTranslate } from '@/i18n/use-translate'

/** Confirms uninstalling a plugin or removing a marketplace. */
export function ClaudePluginRemoveDialog({
  removal,
  busy,
  error,
  onCancel,
  onConfirm
}: {
  removal: { kind: 'plugin' | 'marketplace'; name: string } | null
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const plugin = removal?.kind === 'plugin'
  return (
    <Dialog open={removal !== null} onOpenChange={(open) => !open && !busy && onCancel()}>
      <DialogContent size="confirm" surface="security" busy={busy} initialFocus="cancel">
        <DialogHeader>
          <DialogTitle>
            {plugin
              ? t('settings.claudePlugins.uninstallTitle', 'Uninstall {{name}}?', {
                  name: removal?.name ?? ''
                })
              : t('settings.claudePlugins.removeMarketplaceTitle', 'Remove {{name}}?', {
                  name: removal?.name ?? ''
                })}
          </DialogTitle>
          <DialogDescription>
            {plugin
              ? t(
                  'settings.claudePlugins.uninstallDescription',
                  'Claude Code removes the plugin and its skills from new chats on this host.'
                )
              : t(
                  'settings.claudePlugins.removeMarketplaceDescription',
                  'Claude Code stops listing plugins from this marketplace and uninstalls the ones installed from it.'
                )}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-sm whitespace-pre-wrap text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" disabled={busy} onClick={onCancel}>
            {t('settings.claudePlugins.cancel', 'Cancel')}
          </Button>
          <Button variant="destructive" disabled={busy} onClick={onConfirm}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {plugin
              ? t('settings.claudePlugins.uninstallConfirm', 'Uninstall')
              : t('settings.claudePlugins.removeConfirm', 'Remove')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
