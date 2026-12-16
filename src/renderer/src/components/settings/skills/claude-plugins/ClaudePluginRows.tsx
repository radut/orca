// Claude Code plugins and marketplaces of one host, as rows inside their settings groups.
import { Ellipsis, Loader2, Plus, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import type {
  ClaudeInstalledPlugin,
  ClaudeMarketplace
} from '../../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import { SettingsGroup } from '../../section-layout/SettingsGroup'

const ROW = 'flex min-h-[42px] items-center gap-3'

export const claudePluginBusyKey = (id: string): string => `plugin:${id}`
export const claudeMarketplaceBusyKey = (name: string): string => `marketplace:${name}`

function RowText({
  title,
  line,
  detail
}: {
  title: string
  line: string
  detail: string | null
}): React.JSX.Element {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm leading-5 font-medium" title={title}>
        {title}
      </span>
      <span className="block truncate text-xs leading-4 text-muted-foreground" title={line}>
        {line}
      </span>
      {detail ? (
        <span className="block truncate text-xs leading-4 text-muted-foreground" title={detail}>
          {detail}
        </span>
      ) : null}
    </span>
  )
}

function RowMenu({
  label,
  busy,
  items
}: {
  label: string
  busy: boolean
  items: { label: string; destructive?: boolean; onSelect: () => void }[]
}): React.JSX.Element | null {
  if (items.length === 0) {
    return null
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} disabled={busy}>
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.label}
            variant={item.destructive ? 'destructive' : 'default'}
            onSelect={item.onSelect}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function BusyMark({ busy }: { busy: boolean }): React.JSX.Element {
  // Reserves its width so the row doesn't shift when work starts.
  return (
    <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
      {busy ? <Loader2 className="size-4 animate-spin" /> : null}
    </span>
  )
}

export function ClaudeInstalledPluginsGroup({
  plugins,
  busyKeys,
  onToggle,
  onUpdate,
  onUninstall,
  onInstall,
  onRefresh
}: {
  plugins: readonly ClaudeInstalledPlugin[]
  busyKeys: ReadonlySet<string>
  onToggle: (plugin: ClaudeInstalledPlugin, enabled: boolean) => void
  onUpdate: (plugin: ClaudeInstalledPlugin) => void
  onUninstall: (plugin: ClaudeInstalledPlugin) => void
  onInstall: () => void
  onRefresh: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsGroup
      title={t('settings.claudePlugins.installedTitle', 'Installed plugins')}
      action={
        <span className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('settings.claudePlugins.refresh', 'Refresh')}
            onClick={onRefresh}
          >
            <RefreshCw />
          </Button>
          <Button variant="outline" size="pill" onClick={onInstall}>
            <Plus />
            {t('settings.claudePlugins.install', 'Install plugin')}
          </Button>
        </span>
      }
    >
      {plugins.length === 0 ? (
        <div data-settings-row="" className={`${ROW} text-sm text-muted-foreground`}>
          {t('settings.claudePlugins.noneInstalled', 'No Claude Code plugins installed.')}
        </div>
      ) : (
        plugins.map((plugin) => {
          const busy = busyKeys.has(claudePluginBusyKey(plugin.id))
          const changeable = plugin.scope === 'user'
          const line = [
            plugin.marketplace,
            plugin.version ? `v${plugin.version}` : null,
            plugin.scope
              ? t('settings.claudePlugins.scope', '{{scope}} scope', { scope: plugin.scope })
              : null
          ]
            .filter(Boolean)
            .join(' · ')
          return (
            <div key={plugin.id} data-settings-row="" className={`${ROW} py-2`}>
              <RowText title={plugin.name} line={line} detail={plugin.description} />
              <BusyMark busy={busy} />
              <RowMenu
                label={t('settings.claudePlugins.pluginActions', 'Actions for {{name}}', {
                  name: plugin.name
                })}
                busy={busy}
                items={
                  changeable && !plugin.builtin
                    ? [
                        {
                          label: t('settings.claudePlugins.update', 'Update'),
                          onSelect: () => onUpdate(plugin)
                        },
                        {
                          label: t('settings.claudePlugins.uninstall', 'Uninstall…'),
                          destructive: true,
                          onSelect: () => onUninstall(plugin)
                        }
                      ]
                    : []
                }
              />
              <Switch
                checked={plugin.enabled}
                disabled={busy || !changeable}
                aria-label={t('settings.claudePlugins.enabled', 'Enable {{name}}', {
                  name: plugin.name
                })}
                onCheckedChange={(enabled) => onToggle(plugin, enabled)}
              />
            </div>
          )
        })
      )}
    </SettingsGroup>
  )
}

export function ClaudeMarketplacesGroup({
  marketplaces,
  busyKeys,
  onAdd,
  onUpdate,
  onRemove
}: {
  marketplaces: readonly ClaudeMarketplace[]
  busyKeys: ReadonlySet<string>
  onAdd: () => void
  onUpdate: (marketplace: ClaudeMarketplace) => void
  onRemove: (marketplace: ClaudeMarketplace) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsGroup
      title={t('settings.claudePlugins.marketplacesTitle', 'Marketplaces')}
      action={
        <Button variant="outline" size="pill" onClick={onAdd}>
          <Plus />
          {t('settings.claudePlugins.addMarketplace', 'Add marketplace')}
        </Button>
      }
    >
      {marketplaces.length === 0 ? (
        <div data-settings-row="" className={`${ROW} text-sm text-muted-foreground`}>
          {t('settings.claudePlugins.noMarketplaces', 'No marketplaces added.')}
        </div>
      ) : (
        marketplaces.map((marketplace) => {
          const busy = busyKeys.has(claudeMarketplaceBusyKey(marketplace.name))
          return (
            <div key={marketplace.name} data-settings-row="" className={`${ROW} py-2`}>
              <RowText title={marketplace.name} line={marketplace.source} detail={null} />
              <BusyMark busy={busy} />
              <RowMenu
                label={t('settings.claudePlugins.marketplaceActions', 'Actions for {{name}}', {
                  name: marketplace.name
                })}
                busy={busy}
                items={[
                  {
                    label: t('settings.claudePlugins.update', 'Update'),
                    onSelect: () => onUpdate(marketplace)
                  },
                  {
                    label: t('settings.claudePlugins.removeMarketplace', 'Remove…'),
                    destructive: true,
                    onSelect: () => onRemove(marketplace)
                  }
                ]}
              />
            </div>
          )
        })
      )}
    </SettingsGroup>
  )
}
