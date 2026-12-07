import React, { useCallback, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core'
import { restrictToVerticalAxis } from './sidebar-agent-drag-modifiers'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from '@/lib/class-names'
import { useSidebarAgentRowMove, type SidebarAgentRowMove } from './use-sidebar-agent-row-move'
import type { BranchContext } from './worktree-agent-branch-context'

type Props = {
  keys: readonly string[]
  /** The card's branch context: its workspace's tabs move with their rows, and picking a send
   *  target holds the rows still (same elements, no drag or keys). */
  context: BranchContext
  timerActive: boolean
  Branch: React.ComponentType<{
    paneKey: string
    context: BranchContext
    timerActive: boolean
    root?: boolean
  }>
}

// A short travel keeps a click a click; Esc cancels through dnd-kit's own keydown listener.
const POINTER_ACTIVATION = { activationConstraint: { distance: 4 } }

const blockNativeDrag = (event: React.DragEvent) => event.preventDefault()

/** Root agent rows that reorder by drag or Alt+Up/Down; either moves their tabs too. */
export function SortableAgentRoots({
  keys,
  context,
  timerActive,
  Branch
}: Props): React.JSX.Element {
  const onMove = useSidebarAgentRowMove(context.worktreeId)
  const disabled = Boolean(context.targets)
  const renderRoot = (key: string) => (
    <Branch paneKey={key} context={context} timerActive={timerActive} root />
  )
  const sensors = useSensors(useSensor(PointerSensor, POINTER_ACTIVATION))
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const onDragStart = useCallback((event: DragStartEvent) => {
    setActiveKey(String(event.active.id))
  }, [])
  const onDragEnd = useCallback(
    (event: DragEndEvent) => {
      setActiveKey(null)
      const over = event.over ? String(event.over.id) : null
      const dragged = String(event.active.id)
      if (!over || over === dragged) {
        return
      }
      onMove(dragged, over, keys.indexOf(dragged) < keys.indexOf(over) ? 'after' : 'before')
    },
    [keys, onMove]
  )
  const onDragCancel = useCallback(() => setActiveKey(null), [])
  const items = useMemo(() => [...keys], [keys])
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      autoScroll={{ threshold: { x: 0, y: 0.15 } }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={onDragCancel}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy}>
        {keys.map((key, index) => (
          <SortableAgentRoot
            key={key}
            paneKey={key}
            previousKey={keys[index - 1]}
            nextKey={keys[index + 1]}
            onMove={onMove}
            disabled={disabled}
          >
            {renderRoot(key)}
          </SortableAgentRoot>
        ))}
      </SortableContext>
      {/* In body, so a transformed or clipped sidebar ancestor cannot detach the ghost from the pointer. */}
      {createPortal(
        <DragOverlay dropAnimation={null}>
          {activeKey ? (
            <div className="pointer-events-none rounded-md border border-border bg-sidebar-accent shadow-floating">
              {renderRoot(activeKey)}
            </div>
          ) : null}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

function SortableAgentRoot({
  paneKey,
  previousKey,
  nextKey,
  onMove,
  disabled,
  children
}: {
  disabled: boolean
  paneKey: string
  previousKey: string | undefined
  nextKey: string | undefined
  onMove: SidebarAgentRowMove
  children: React.ReactNode
}): React.JSX.Element {
  const { setNodeRef, listeners, transform, transition, isDragging, isOver, active } = useSortable({
    id: paneKey,
    disabled
  })
  const onKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (disabled || !event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) {
        return
      }
      const up = event.key === 'ArrowUp'
      const target = up ? previousKey : event.key === 'ArrowDown' ? nextKey : undefined
      if (target === undefined) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      onMove(paneKey, target, up ? 'before' : 'after')
    },
    [disabled, onMove, paneKey, previousKey, nextKey]
  )
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      onKeyDownCapture={onKeyDown}
      onDragStart={blockNativeDrag}
      aria-keyshortcuts={disabled ? undefined : 'Alt+ArrowUp Alt+ArrowDown'}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'select-none',
        // The row stays as a gap where it will land; the overlay follows the pointer.
        isDragging && 'opacity-30',
        isOver && active && !isDragging && 'rounded-md ring-1 ring-ring'
      )}
    >
      {children}
    </div>
  )
}
