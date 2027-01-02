import { useEffect, useMemo, useState } from 'react'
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
import type { ClaudeAvailablePlugin } from '../../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import { errorMessage } from '../../../../../../shared/errors/error-message'

// Marketplaces list thousands of plugins; the search narrows them.
const SHOWN_LIMIT = 100

type AvailableLoad =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; plugins: ClaudeAvailablePlugin[] }

export function filterClaudeAvailablePlugins(
  plugins: readonly ClaudeAvailablePlugin[],
  query: string
): ClaudeAvailablePlugin[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) {
    return [...plugins]
  }
  return plugins.filter((plugin) => {
    const haystack = `${plugin.id} ${plugin.description ?? ''}`.toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

export function ClaudePluginInstallDialog({
  open,
  onOpenChange,
  loadAvailable,
  busyIds,
  onInstall,
  error
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  loadAvailable: () => Promise<ClaudeAvailablePlugin[]>
  busyIds: ReadonlySet<string>
  onInstall: (plugin: ClaudeAvailablePlugin) => void
  /** The failed install's own message, shown where the user is looking. */
  error: string | null
}): React.JSX.Element {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [load, setLoad] = useState<AvailableLoad>({ state: 'loading' })

  useEffect(() => {
    if (!open) {
      return
    }
    let current = true
    setLoad({ state: 'loading' })
    loadAvailable()
      .then((plugins) => current && setLoad({ state: 'ready', plugins }))
      .catch(
        (cause: unknown) =>
          current &&
          setLoad({
            state: 'error',
            message: errorMessage(cause)
          })
      )
    return () => {
      current = false
    }
  }, [open, loadAvailable])

  const matches = useMemo(
    () => (load.state === 'ready' ? filterClaudeAvailablePlugins(load.plugins, query) : []),
    [load, query]
  )
  const installing = busyIds.size > 0

  return (
    <Dialog open={open} onOpenChange={(next) => !installing && onOpenChange(next)}>
      <DialogContent size="list" surface="security" busy={installing}>
        <DialogHeader>
          <DialogTitle>{t('settings.claudePlugins.installTitle', 'Install a plugin')}</DialogTitle>
          <DialogDescription>
            {t(
              'settings.claudePlugins.installDescription',
              'Plugins run code and add skills, agents and hooks to Claude Code. Install only plugins you trust.'
            )}
          </DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('settings.claudePlugins.searchPlaceholder', 'Search plugins')}
          aria-label={t('settings.claudePlugins.searchPlaceholder', 'Search plugins')}
        />
        {error ? (
          <p role="alert" className="text-sm whitespace-pre-wrap text-destructive">
            {error}
          </p>
        ) : null}
        <div className="scrollbar-sleek -mx-1 max-h-[min(22rem,50dvh)] overflow-y-auto px-1">
          {load.state === 'loading' ? (
            <p className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t('settings.claudePlugins.loadingAvailable', 'Reading marketplaces…')}
            </p>
          ) : load.state === 'error' ? (
            <p role="alert" className="py-3 text-sm whitespace-pre-wrap text-destructive">
              {load.message}
            </p>
          ) : matches.length === 0 ? (
            <p className="py-3 text-sm text-muted-foreground">
              {t('settings.claudePlugins.noMatches', 'No plugins match.')}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {matches.slice(0, SHOWN_LIMIT).map((plugin) => {
                const busy = busyIds.has(plugin.id)
                return (
                  <li key={plugin.id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" title={plugin.id}>
                        {plugin.name}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[plugin.marketplace, plugin.version ? `v${plugin.version}` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {plugin.description ? (
                        <span
                          className="block truncate text-xs text-muted-foreground"
                          title={plugin.description}
                        >
                          {plugin.description}
                        </span>
                      ) : null}
                    </span>
                    <Button
                      variant="secondary"
                      size="pill"
                      disabled={installing}
                      onClick={() => onInstall(plugin)}
                    >
                      {busy ? <Loader2 className="animate-spin" /> : null}
                      {t('settings.claudePlugins.installOne', 'Install')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        {matches.length > SHOWN_LIMIT ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'settings.claudePlugins.showingSome',
              'Showing {{shown}} of {{total}}. Search to narrow the list.',
              { shown: SHOWN_LIMIT, total: matches.length }
            )}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" disabled={installing} onClick={() => onOpenChange(false)}>
            {t('settings.claudePlugins.close', 'Close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
