import type { ReactNode } from 'react'
import { AlarmClock, Check, EyeOff, RotateCcw, Trash2 } from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { useTranslate } from '@/i18n/use-translate'

export function ThreadMenu({
  disabled,
  children,
  done,
  action,
  onToggle,
  onSnooze,
  onHide,
  onDelete
}: {
  disabled?: boolean
  children: ReactNode
  done: boolean
  action: string
  onToggle?: () => void
  onSnooze?: () => void
  onHide?: () => void
  onDelete: () => void
}) {
  const t = useTranslate()
  const Icon = done ? RotateCcw : Check
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {onToggle && (
          <ContextMenuItem onSelect={onToggle}>
            <Icon />
            {action}
          </ContextMenuItem>
        )}
        {onSnooze && (
          <ContextMenuItem onSelect={onSnooze}>
            <AlarmClock />
            {t('threads.snoozeUntilReply', 'Snooze until next reply')}
          </ContextMenuItem>
        )}
        {onHide && (
          <ContextMenuItem onSelect={onHide}>
            <EyeOff />
            {t('threads.hide', 'Hide')}
          </ContextMenuItem>
        )}
        {(onToggle || onSnooze || onHide) && <ContextMenuSeparator />}
        <ContextMenuItem disabled={disabled} variant="destructive" onSelect={onDelete}>
          <Trash2 />
          {t('threads.delete', 'Delete thread')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
