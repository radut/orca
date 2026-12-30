import { useCallback, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { ClaudeAvailablePlugin } from '../../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import { getLocalExecutionHostLabel } from '../../../../../../shared/execution-host/execution-host'
import { listAvailableClaudePlugins } from '@/runtime/skills/claude-plugins/claude-plugins-client'
import type { SettingsHostScope } from '../../../../runtime/hosts/selection/settings-host-scope'
import { usePickedSettingsHostName } from '../../host-scope/setting-scope-label'
import {
  ClaudeInstalledPluginsGroup,
  ClaudeMarketplacesGroup,
  claudeMarketplaceBusyKey,
  claudePluginBusyKey
} from './ClaudePluginRows'
import { ClaudePluginInstallDialog } from './ClaudePluginInstallDialog'
import { ClaudeMarketplaceAddDialog } from './ClaudeMarketplaceAddDialog'
import { ClaudePluginRemoveDialog } from './ClaudePluginRemoveDialog'
import { useClaudePlugins, type ClaudePluginsController } from './use-claude-plugins'

const ADD_MARKETPLACE_KEY = 'marketplace-add'

type Removal =
  | { kind: 'plugin'; name: string; id: string; scope: 'user' }
  | { kind: 'marketplace'; name: string }

export function ClaudePluginsSettingsPane({
  hostScope
}: {
  hostScope: SettingsHostScope
}): React.JSX.Element {
  const controller = useClaudePlugins(hostScope.target, hostScope.available)
  const hostLabel = usePickedSettingsHostName() ?? getLocalExecutionHostLabel()
  const target = hostScope.target
  const loadAvailable = useCallback(() => listAvailableClaudePlugins(target), [target])
  return (
    <ClaudePluginsSettingsContent
      controller={controller}
      hostLabel={hostLabel}
      hostAvailable={hostScope.available}
      loadAvailable={loadAvailable}
    />
  )
}

/** Everything below the host choice, so a fixture can render it with made-up data. */
export function ClaudePluginsSettingsContent({
  controller,
  hostLabel,
  hostAvailable,
  loadAvailable
}: {
  controller: ClaudePluginsController
  hostLabel: string
  hostAvailable: boolean
  loadAvailable: () => Promise<ClaudeAvailablePlugin[]>
}): React.JSX.Element {
  const t = useTranslate()
  const { load, busyKeys, actionError, run } = controller
  const [installOpen, setInstallOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [removal, setRemoval] = useState<Removal | null>(null)
  // Errors from a dialog's own command show in that dialog; the rest above the lists.
  const dialogOpen = installOpen || addOpen || removal !== null

  if (!hostAvailable) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('settings.claudePlugins.hostUnavailable', '{{host}} is not available.', {
          host: hostLabel
        })}
      </p>
    )
  }
  if (load.state === 'loading') {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        {t('settings.claudePlugins.loading', 'Reading Claude Code plugins on {{host}}…', {
          host: hostLabel
        })}
      </p>
    )
  }
  if (load.state === 'unsupported') {
    return (
      <p className="text-sm text-muted-foreground">
        {t(
          'settings.claudePlugins.unsupported',
          'Update Orca on {{host}} to manage its Claude Code plugins.',
          { host: hostLabel }
        )}
      </p>
    )
  }
  if (load.state === 'error') {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {t(
            'settings.claudePlugins.loadFailed',
            'Couldn’t read Claude Code plugins on {{host}}.',
            { host: hostLabel }
          )}
        </p>
        <pre className="text-xs whitespace-pre-wrap text-destructive">{load.message}</pre>
        <Button variant="outline" size="sm" onClick={controller.reload}>
          {t('settings.claudePlugins.retry', 'Try again')}
        </Button>
      </div>
    )
  }

  const { installed, marketplaces } = load.inventory
  const installBusyIds = new Set(
    [...busyKeys].filter((key) => key.startsWith('install:')).map((key) => key.slice(8))
  )
  const removalKey =
    removal?.kind === 'plugin'
      ? claudePluginBusyKey(removal.id)
      : removal
        ? claudeMarketplaceBusyKey(removal.name)
        : null

  const install = async (plugin: ClaudeAvailablePlugin): Promise<void> => {
    if (await run(`install:${plugin.id}`, { action: 'install', pluginId: plugin.id })) {
      setInstallOpen(false)
    }
  }
  const addMarketplace = async (source: string): Promise<void> => {
    if (await run(ADD_MARKETPLACE_KEY, { action: 'marketplace-add', source })) {
      setAddOpen(false)
    }
  }
  const confirmRemoval = async (): Promise<void> => {
    if (!removal || !removalKey) {
      return
    }
    const done = await run(
      removalKey,
      removal.kind === 'plugin'
        ? { action: 'uninstall', pluginId: removal.id, scope: removal.scope }
        : { action: 'marketplace-remove', name: removal.name }
    )
    if (done) {
      setRemoval(null)
    }
  }
  const openDialog = (open: () => void): void => {
    controller.dismissActionError()
    open()
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        {t(
          'settings.claudePlugins.hostNote',
          'Changes run Claude Code’s own plugin commands on {{host}} for the account its chats use. New chats pick them up.',
          { host: hostLabel }
        )}
      </p>
      {actionError && !dialogOpen ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 px-3 py-2"
        >
          <pre className="min-w-0 flex-1 text-xs whitespace-pre-wrap text-destructive">
            {actionError}
          </pre>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('settings.claudePlugins.dismissError', 'Dismiss')}
            onClick={controller.dismissActionError}
          >
            <X />
          </Button>
        </div>
      ) : null}
      <ClaudeInstalledPluginsGroup
        plugins={installed}
        busyKeys={busyKeys}
        onRefresh={controller.reload}
        onInstall={() => openDialog(() => setInstallOpen(true))}
        onToggle={(plugin, enabled) => {
          if (plugin.scope === 'user') {
            void run(claudePluginBusyKey(plugin.id), {
              action: enabled ? 'enable' : 'disable',
              pluginId: plugin.id,
              scope: plugin.scope
            })
          }
        }}
        onUpdate={(plugin) => {
          if (plugin.scope === 'user') {
            void run(claudePluginBusyKey(plugin.id), {
              action: 'update',
              pluginId: plugin.id,
              scope: plugin.scope
            })
          }
        }}
        onUninstall={({ name, id, scope }) => {
          if (scope === 'user') {
            openDialog(() => setRemoval({ kind: 'plugin', name, id, scope }))
          }
        }}
      />
      <ClaudeMarketplacesGroup
        marketplaces={marketplaces}
        busyKeys={busyKeys}
        onAdd={() => openDialog(() => setAddOpen(true))}
        onUpdate={(marketplace) =>
          void run(claudeMarketplaceBusyKey(marketplace.name), {
            action: 'marketplace-update',
            name: marketplace.name
          })
        }
        onRemove={(marketplace) =>
          openDialog(() => setRemoval({ kind: 'marketplace', name: marketplace.name }))
        }
      />
      <ClaudePluginInstallDialog
        open={installOpen}
        onOpenChange={(open) => {
          controller.dismissActionError()
          setInstallOpen(open)
        }}
        loadAvailable={loadAvailable}
        busyIds={installBusyIds}
        onInstall={(plugin) => void install(plugin)}
        error={installOpen ? actionError : null}
      />
      <ClaudeMarketplaceAddDialog
        key={addOpen ? 'open' : 'closed'}
        open={addOpen}
        busy={busyKeys.has(ADD_MARKETPLACE_KEY)}
        error={addOpen ? actionError : null}
        onOpenChange={(open) => {
          controller.dismissActionError()
          setAddOpen(open)
        }}
        onAdd={(source) => void addMarketplace(source)}
      />
      <ClaudePluginRemoveDialog
        removal={removal}
        busy={removalKey !== null && busyKeys.has(removalKey)}
        error={removal ? actionError : null}
        onCancel={() => {
          controller.dismissActionError()
          setRemoval(null)
        }}
        onConfirm={() => void confirmRemoval()}
      />
    </div>
  )
}
