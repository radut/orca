import { useCallback } from 'react'
import { Network } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { useRuntimeHostStatusViewSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { fleetOffer } from './fleet-coordinators'
import type { FleetViewIntent } from '../../../../shared/orchestration/fleet-dashboard/fleet-view-request'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'

/** A paired server that coordinates a fleet: its Fleet button in the sidebar header, with the
 *  join actions on right-click. Shown only while that server advertises its fleet. */
export function HostSectionFleetButton({
  environmentId,
  label
}: {
  environmentId: string
  label: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const offer = useRuntimeHostStatusViewSelector(environmentId, fleetOffer)
  const openFleetPage = appStoreActions.openFleetPage
  const active = useAppStoreFields(
    ['activeView', 'fleetView'],
    (s) =>
      s.activeView === 'fleet' &&
      s.fleetView.target.kind === 'environment' &&
      s.fleetView.target.environmentId === environmentId
  )
  const open = useCallback(
    (intent?: FleetViewIntent) =>
      openFleetPage({ target: { kind: 'environment', environmentId }, intent, label }),
    [environmentId, label, openFleetPage]
  )
  if (offer === 'none') {
    return null
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('fleet.sidebar.openOf', 'Fleet of {{name}}', { name: label })}
          aria-current={active ? 'page' : undefined}
          data-host-fleet-button={environmentId}
          onClick={() => open()}
          className={cn(
            'inline-flex h-5 shrink-0 items-center gap-1 rounded px-1.5 text-[10px] font-medium transition-colors',
            active
              ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
              : 'text-muted-foreground hover:bg-worktree-sidebar-foreground/8'
          )}
        >
          <Network className="size-3" />
          {t('fleet.page.title', 'Fleet')}
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => open()}>
          {t('fleet.sidebar.open', 'Open Fleet')}
        </ContextMenuItem>
        {offer === 'join' ? (
          <>
            <ContextMenuItem onSelect={() => open('joinLink')}>
              {t('fleet.join.generate', 'Generate worker join link…')}
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => open('joinablePool')}>
              {t('fleet.join.createPool', 'Create joinable pool…')}
            </ContextMenuItem>
          </>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  )
}
