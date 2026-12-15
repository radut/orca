import { memo, useRef } from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { ResourceRowContextMenu } from '../popover/resource-row-context-menu'
import { resourceKillAction, resourceSleepAction } from '../popover/resource-row-menu-actions'
import type { ResourcePtyGroup } from './resource-pty-view-model'
import {
  useResourcePtyGroupCanEnd,
  type useResourcePtyEndableGroups
} from './use-resource-pty-endable-groups'

export const ResourcePtyGroupRow = memo(function ResourcePtyGroupRow({
  group,
  open,
  allowEndAll,
  endableGroups,
  checking,
  onToggle,
  onEndAll,
  onSleepWorkspaces
}: {
  group: ResourcePtyGroup
  open: boolean
  allowEndAll: boolean
  endableGroups: ReturnType<typeof useResourcePtyEndableGroups>
  checking: boolean
  onToggle: (key: string) => void
  onEndAll: (group: ResourcePtyGroup, source: Element) => void
  onSleepWorkspaces: (worktrees: readonly Worktree[]) => void
}) {
  const t = useTranslate()
  const canEndAll = useResourcePtyGroupCanEnd(endableGroups, group.key)
  const rowRef = useRef<HTMLDivElement>(null)
  const name =
    group.kind === 'unbound'
      ? t('resourceManager.pty.notInTab', 'Not in a tab')
      : (group.name ?? t('resourceManager.pty.unassigned', 'Unassigned'))
  const endAllReason = checking
    ? t('resourceManager.pty.checkingProcesses', 'Checking processes…')
    : !allowEndAll || !canEndAll
      ? t('resourceManager.pty.endAllUnavailable', 'None of these PTYs can be ended right now.')
      : null
  return (
    <ResourceRowContextMenu
      actions={() => [
        group.kind === 'workspace'
          ? resourceSleepAction(
              group.rows.map((row) => row.workspaceId),
              onSleepWorkspaces
            )
          : {
              ...resourceSleepAction([], onSleepWorkspaces),
              disabledReason: t(
                'resourceManager.pty.sleepUnbound',
                'These PTYs have no tab, so sleeping a workspace would not end them.'
              )
            },
        resourceKillAction(t('resourceManager.pty.endAll', 'End all'), endAllReason, () => {
          if (rowRef.current) {
            onEndAll(group, rowRef.current)
          }
        })
      ]}
    >
      <div
        ref={rowRef}
        data-resource-pty-group={group.key}
        className="group/line flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-accent"
      >
        <button
          type="button"
          title={name}
          aria-expanded={open}
          onClick={() => onToggle(group.key)}
          className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="truncate">{name}</span>
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
              open && 'rotate-90'
            )}
          />
          <span className="sr-only">
            {t('resourceManager.pty.count', '{{count}} PTYs', {
              count: group.rows.length,
              defaultValue_one: '{{count}} PTY'
            })}
          </span>
        </button>
        {/* Stays mounted so screen readers hear the text when the check starts. */}
        <span role="status" className={checking ? 'text-2xs text-muted-foreground' : 'sr-only'}>
          {checking && t('resourceManager.pty.checkingProcesses', 'Checking processes…')}
        </span>
        <Button
          variant="ghost-destructive"
          size="xs-compact"
          disabled={!allowEndAll || !canEndAll}
          hidden={checking}
          onClick={(event) => onEndAll(group, event.currentTarget)}
          aria-label={t('resourceManager.pty.endAllNamed', 'End all PTYs in {{group}}', {
            group: name
          })}
          className={cn(
            'hidden',
            !checking && 'group-has-[:focus-visible]/line:inline-flex group-hover/line:inline-flex'
          )}
        >
          {t('resourceManager.pty.endAll', 'End all')}
        </Button>
      </div>
    </ResourceRowContextMenu>
  )
})
