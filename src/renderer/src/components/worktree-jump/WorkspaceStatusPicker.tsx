import { useCallback, useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { toast } from 'sonner'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { FooterKeyHint } from '@/components/ui/footer-key-hint'
import { getWorkspaceStatusVisualMeta } from '@/components/sidebar/workspace-status/presentation/workspace-status'
import { useModalReturnFocus } from '@/lib/pane-manager/pane-focus/useModalReturnFocus'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { selectWorkspaceStatusesForHost } from '@/store/workspaces/status/host-workspace-status-columns'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { getWorkspaceStatus } from '#shared/workspace/status/workspace-statuses'
import { useAppStoreKey } from '@/store/use-app-store-keys'

const CLOSE_LINGER_MS = 300

export default function WorkspaceStatusPicker(): React.JSX.Element | null {
  const visible = useAppStoreKey(
    'activeModal',
    (activeModal) => activeModal === 'workspace-status-picker'
  )
  const [lingering, setLingering] = useState(visible)
  useEffect(() => {
    if (visible) {
      setLingering(true)
      return
    }
    const timer = window.setTimeout(() => setLingering(false), CLOSE_LINGER_MS)
    return () => window.clearTimeout(timer)
  }, [visible])

  if (!visible && !lingering) {
    return null
  }
  return (
    <RecoverableRenderErrorBoundary
      surface="modal"
      compact
      boundaryId="modal.workspace-status-picker"
      resetKey={visible}
    >
      <WorkspaceStatusPickerContent visible={visible} />
    </RecoverableRenderErrorBoundary>
  )
}

function WorkspaceStatusPickerContent({ visible }: { visible: boolean }): React.JSX.Element {
  const t = useTranslate()
  const closeModal = appStoreActions.closeModal
  const worktree = useActiveWorktree()
  const workspaceStatuses = useAppStoreKey('workspaceStatuses')
  const hostWorkspaceStatuses = useAppStoreKey('hostWorkspaceStatuses')
  const removedRuntimeEnvironmentIds = useAppStoreKey('removedRuntimeEnvironmentIds')
  // Why: a paired host offers its own columns, so its workspaces see them here too.
  const statuses = useMemo(
    () =>
      selectWorkspaceStatusesForHost(
        { workspaceStatuses, hostWorkspaceStatuses, removedRuntimeEnvironmentIds },
        worktree
      ),
    [workspaceStatuses, hostWorkspaceStatuses, removedRuntimeEnvironmentIds, worktree]
  )
  const currentStatus = worktree ? getWorkspaceStatus(worktree, statuses) : ''

  const { captureReturnFocus } = useModalReturnFocus(visible)

  // Start every open on the workspace's own status, so one arrow key reaches its neighbor.
  const [selected, setSelected] = useState(currentStatus)
  const [query, setQuery] = useState('')
  const [previousVisible, setPreviousVisible] = useState(visible)
  if (visible !== previousVisible) {
    setPreviousVisible(visible)
    if (visible) {
      setQuery('')
      setSelected(currentStatus)
    }
  }

  const handleSelect = useCallback(
    (statusId: string) => {
      closeModal()
      if (!worktree || statusId === currentStatus) {
        return
      }
      void useAppStore
        .getState()
        .updateWorktreeMeta(
          worktree.id,
          { workspaceStatus: statusId },
          { executionHostId: worktree.hostId ?? 'local' }
        )
        .then((result) => {
          if (!result.ok) {
            toast.error(result.error)
          }
        })
    },
    [closeModal, currentStatus, worktree]
  )

  return (
    <CommandDialog
      open={visible}
      onOpenChange={(open) => !open && closeModal()}
      title={t('auto.components.cmd.j.workspaceStatusPicker.title', 'Move to Status')}
      description={t(
        'auto.components.cmd.j.workspaceStatusPicker.description',
        'Choose a status for the current workspace.'
      )}
      contentClassName="w-[520px]"
      onOpenAutoFocus={captureReturnFocus}
      // Why: the focus hook returns focus to the tab the user came from.
      onCloseAutoFocus={(event) => event.preventDefault()}
      commandProps={{ loop: true, value: selected, onValueChange: setSelected }}
    >
      <CommandInput
        placeholder={t(
          'auto.components.cmd.j.workspaceStatusPicker.placeholder',
          'Search statuses...'
        )}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>
          {t('auto.components.cmd.j.workspaceStatusPicker.empty', 'No matching statuses.')}
        </CommandEmpty>
        {statuses.map((status) => {
          const meta = getWorkspaceStatusVisualMeta(status)
          return (
            <CommandItem
              key={status.id}
              value={status.id}
              keywords={[status.label]}
              onSelect={() => handleSelect(status.id)}
            >
              <meta.icon className={cn('size-4', meta.tone)} />
              <span className="min-w-0 flex-1 truncate">{status.label}</span>
              {status.id === currentStatus ? (
                <Check className="size-3.5 text-muted-foreground" aria-hidden="true" />
              ) : null}
            </CommandItem>
          )
        })}
      </CommandList>
      <div className="flex items-center justify-end border-t border-border/60 px-3.5 py-2.5 text-[11px] text-muted-foreground/82">
        <div className="flex items-center gap-2">
          <FooterKeyHint>
            {t('auto.components.cmd.j.workspaceStatusPicker.enterKey', 'Enter')}
          </FooterKeyHint>
          <span>{t('auto.components.cmd.j.workspaceStatusPicker.select', 'Select')}</span>
          <FooterKeyHint>
            {t('auto.components.cmd.j.workspaceStatusPicker.escKey', 'Esc')}
          </FooterKeyHint>
          <span>{t('auto.components.cmd.j.workspaceStatusPicker.close', 'Close')}</span>
          <FooterKeyHint>↑↓</FooterKeyHint>
          <span>{t('auto.components.cmd.j.workspaceStatusPicker.move', 'Move')}</span>
        </div>
      </div>
    </CommandDialog>
  )
}
