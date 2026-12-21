import type React from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { openKeyboardContextMenu } from '@/components/right-sidebar/activity-bar/activity-bar-buttons'

export type ResourceRowMenuAction = {
  key: string
  label: string
  icon: React.ReactNode
  destructive?: boolean
  /** Shown under a disabled item, so the user sees why it can't run. */
  disabledReason: string | null
  onSelect: () => void
}

/** Right-click, the context-menu key or Shift+F10 on a Resources row opens its actions. */
export function ResourceRowContextMenu({
  children,
  actions
}: {
  children: React.ReactElement
  /** Read only while the menu is open, so closed rows don't subscribe to anything. */
  actions: () => readonly ResourceRowMenuAction[]
}): React.JSX.Element {
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild onKeyDown={openKeyboardContextMenu}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="max-w-64">
        <ResourceRowMenuItems actions={actions} />
      </ContextMenuContent>
    </ContextMenu>
  )
}

function ResourceRowMenuItems({
  actions
}: {
  actions: () => readonly ResourceRowMenuAction[]
}): React.JSX.Element {
  return (
    <>
      {actions().map((action) => (
        <ContextMenuItem
          key={action.key}
          variant={action.destructive ? 'destructive' : 'default'}
          disabled={action.disabledReason !== null}
          onSelect={action.onSelect}
          className="items-start"
        >
          <span className="mt-0.5 flex shrink-0">{action.icon}</span>
          <span className="flex min-w-0 flex-col">
            <span>{action.label}</span>
            {action.disabledReason && (
              <span className="text-2xs text-pretty text-muted-foreground">
                {action.disabledReason}
              </span>
            )}
          </span>
        </ContextMenuItem>
      ))}
    </>
  )
}
