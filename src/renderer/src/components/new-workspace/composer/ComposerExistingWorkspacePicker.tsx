import React, { useId, useMemo, useState } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import StatusIndicator from '@/components/sidebar/workspace-card/surface/StatusIndicator'
import { getWorktreeStatusLabel } from '@/lib/workspace/activity/worktree-status'
import { branchDisplayName } from '@/components/sidebar/workspace-card/identity/worktree-branch-display'
import {
  useHostScopedWorktreeActivityStatuses,
  worktreeActivityKey
} from '@/components/sidebar/workspace-card/activity/use-worktree-activity-statuses'
import { worktreeOwnerMatchesHost } from '@/lib/workspace/ownership/workspace-catalog-owner-index'
import type {
  ExistingWorkspaceRef,
  ExistingWorkspaceScope
} from '@/lib/workspace/creation/existing-workspace/start-in-existing-workspace'
import { isWorktreeRetiredByRemoval } from '../../../../../shared/worktree/removal/removal-visibility'
import { compareWorktreeDisplayName } from '../../../../../shared/worktree/display-name-order'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { getFolderWorkspaceHostId } from '../../../../../shared/folder-workspaces/folder-workspace-host-id'
import type { WorktreeStatus } from '../../../../../shared/worktree/row-display/worktree-status-rollup'
import {
  PICKER_ROW_SUBTITLE_CLASS,
  PICKER_ROW_TITLE_CLASS
} from '../type-ahead/type-ahead-combobox-styles'

type Candidate = { ref: ExistingWorkspaceRef; name: string; detail: string | null }

const NEW_WORKSPACE_VALUE = 'new-workspace'
const BUSY_STATUSES = new Set<WorktreeStatus>(['working', 'monitoring', 'permission'])

function useExistingWorkspaceCandidates(scope: ExistingWorkspaceScope): Candidate[] {
  const { kind, hostId } = scope
  const ownerId = scope.kind === 'repo' ? scope.repoId : scope.projectGroupId
  const repoWorktrees = useAppStoreEntry('worktreesByRepo', kind === 'repo' ? ownerId : null)
  const folderWorkspaces = useAppStoreKey('folderWorkspaces')
  const projectGroups = useAppStoreKey('projectGroups')
  // Why primitive deps: a fresh scope object each render must not re-create the status subscription.
  return useMemo(() => {
    if (kind === 'repo') {
      return (repoWorktrees ?? [])
        .filter(
          (worktree) =>
            !worktree.isArchived &&
            !worktree.isBare &&
            !isWorktreeRetiredByRemoval(worktree) &&
            worktreeOwnerMatchesHost(worktree, hostId)
        )
        .sort(
          (a, b) =>
            Number(b.isMainWorktree) - Number(a.isMainWorktree) || compareWorktreeDisplayName(a, b)
        )
        .map((worktree) => ({
          ref: { id: worktree.id, hostId },
          name: worktree.displayName,
          detail: worktree.branch ? branchDisplayName(worktree.branch) : null
        }))
    }
    return folderWorkspaces
      .filter(
        (workspace) =>
          workspace.projectGroupId === ownerId &&
          !workspace.isArchived &&
          getFolderWorkspaceHostId(workspace, projectGroups) === hostId
      )
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((workspace) => ({
        ref: { id: folderWorkspaceKey(workspace.id), hostId },
        name: workspace.name,
        detail: null
      }))
  }, [folderWorkspaces, hostId, kind, ownerId, projectGroups, repoWorktrees])
}

/** "Start in": a new workspace (default) or one the project already has on this host. */
export function ComposerExistingWorkspacePicker({
  scope,
  value,
  onChange,
  disabled = false
}: {
  scope: ExistingWorkspaceScope
  value: ExistingWorkspaceRef | null
  onChange: (next: ExistingWorkspaceRef | null) => void
  disabled?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const labelId = useId()
  const [open, setOpen] = useState(false)
  const candidates = useExistingWorkspaceCandidates(scope)
  const refs = useMemo(() => candidates.map((candidate) => candidate.ref), [candidates])
  const statuses = useHostScopedWorktreeActivityStatuses(refs)
  // Why: keep a vanished pick visible so it can be changed instead of silently retargeting Start.
  if (candidates.length === 0 && !value) {
    return null
  }
  const selected = value ? candidates.find((candidate) => candidate.ref.id === value.id) : undefined
  const selectedStatus = selected ? statuses.get(worktreeActivityKey(selected.ref)) : undefined
  const newWorkspaceLabel = t(
    'auto.components.ComposerExistingWorkspacePicker.new',
    'New workspace'
  )

  const select = (next: ExistingWorkspaceRef | null): void => {
    onChange(next)
    setOpen(false)
  }

  return (
    <div className="min-w-0 space-y-1">
      <span id={labelId} className="block text-xs font-medium text-muted-foreground">
        {t('auto.components.ComposerExistingWorkspacePicker.label', 'Start in')}
      </span>
      <Popover open={open && !disabled} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-labelledby={labelId}
            disabled={disabled}
            className="w-full justify-between"
          >
            <span className="flex min-w-0 items-center gap-2">
              {selectedStatus ? (
                <StatusIndicator status={selectedStatus} aria-hidden="true" />
              ) : null}
              <span className={cn('truncate', value && !selected && 'text-muted-foreground')}>
                {selected?.name ??
                  (value
                    ? t(
                        'auto.components.ComposerExistingWorkspacePicker.unavailable',
                        'Workspace no longer available'
                      )
                    : newWorkspaceLabel)}
              </span>
            </span>
            <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          avoidCollisions
          collisionPadding={24}
          wheelScroll
          className="flex max-h-[min(var(--radix-popover-content-available-height),22rem)] w-[var(--radix-popover-trigger-width)] flex-col overflow-hidden"
        >
          <Command surface="inline" className="min-h-0">
            <CommandInput
              variant="picker"
              wrapperClassName="shrink-0"
              placeholder={t(
                'auto.components.ComposerParentWorktreePicker.searchPlaceholder',
                'Search workspaces...'
              )}
            />
            <CommandList className="max-h-[248px] min-h-0 flex-1">
              <CommandEmpty>
                {t('auto.components.ComposerParentWorktreePicker.noMatches', 'No matches.')}
              </CommandEmpty>
              <CommandItem value={NEW_WORKSPACE_VALUE} onSelect={() => select(null)}>
                <Check className={cn('size-3.5 shrink-0', value && 'opacity-0')} />
                <span className={PICKER_ROW_TITLE_CLASS}>{newWorkspaceLabel}</span>
              </CommandItem>
              {candidates.map((candidate) => {
                const status = statuses.get(worktreeActivityKey(candidate.ref)) ?? 'inactive'
                return (
                  <CommandItem
                    key={candidate.ref.id}
                    value={candidate.ref.id}
                    keywords={[candidate.name, candidate.detail ?? '']}
                    onSelect={() => select(candidate.ref)}
                  >
                    <Check
                      className={cn(
                        'size-3.5 shrink-0',
                        value?.id !== candidate.ref.id && 'opacity-0'
                      )}
                    />
                    <StatusIndicator status={status} aria-hidden="true" />
                    <span className="sr-only">{getWorktreeStatusLabel(status)}</span>
                    <div className="min-w-0 flex-1">
                      <div className={PICKER_ROW_TITLE_CLASS}>{candidate.name}</div>
                      {candidate.detail ? (
                        <div className={PICKER_ROW_SUBTITLE_CLASS}>{candidate.detail}</div>
                      ) : null}
                    </div>
                  </CommandItem>
                )
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {selectedStatus && BUSY_STATUSES.has(selectedStatus) ? (
        <p className="text-[11px] text-muted-foreground">
          {t(
            'auto.components.ComposerExistingWorkspacePicker.busy',
            'An agent is already active here. The new chat opens beside it.'
          )}
        </p>
      ) : null}
    </div>
  )
}
