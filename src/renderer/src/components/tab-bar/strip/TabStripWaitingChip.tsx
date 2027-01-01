import React, { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentQuestionIcon } from '@/components/agent/status/AgentQuestionIcon'
import {
  findOffscreenTabStripSlots,
  findTabStripSlot,
  revealTabStripSlot
} from './tab-strip-slot-geometry'

/** Set on a tab root by SortableTab; `permission` is the needs-you state its leading icon draws. */
const WAITING_TAB_SELECTOR = '[data-agent-activity-status="permission"]'

type OffscreenWaiting = { count: number; nearestId: string | null }

const NONE: OffscreenWaiting = { count: 0, nearestId: null }

function readOffscreenWaiting(strip: HTMLElement, side: 'start' | 'end'): OffscreenWaiting {
  const slots = findOffscreenTabStripSlots(
    strip,
    (slot) => slot.querySelector(WAITING_TAB_SELECTOR) !== null
  )[side]
  return slots.length === 0
    ? NONE
    : { count: slots.length, nearestId: slots[0].dataset.tabStripSlot ?? null }
}

/** Beside a chevron: how many waiting tabs sit past that edge; a click reveals and activates the nearest. */
export function TabStripWaitingChip({
  side,
  stripRef,
  subscribeToStripResize,
  onActivateSlot
}: {
  side: 'start' | 'end'
  stripRef: React.RefObject<HTMLElement | null>
  subscribeToStripResize: (listener: () => void) => () => void
  onActivateSlot: (slotId: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [waiting, setWaiting] = useState<OffscreenWaiting>(NONE)

  useEffect(() => {
    const strip = stripRef.current
    if (!strip) {
      return
    }
    let frame = 0
    const update = (): void => {
      frame = 0
      const next = readOffscreenWaiting(strip, side)
      setWaiting((previous) =>
        previous.count === next.count && previous.nearestId === next.nearestId ? previous : next
      )
    }
    const schedule = (): void => {
      if (frame === 0) {
        frame = requestAnimationFrame(update)
      }
    }
    update()
    strip.addEventListener('scroll', schedule, { passive: true })
    const unsubscribe = subscribeToStripResize(schedule)
    // Why: a tab turns waiting without moving, so neither scroll nor resize would report it.
    const mutations = new MutationObserver(schedule)
    mutations.observe(strip, {
      subtree: true,
      childList: true,
      attributeFilter: ['data-agent-activity-status']
    })
    return () => {
      strip.removeEventListener('scroll', schedule)
      unsubscribe()
      mutations.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [side, stripRef, subscribeToStripResize])

  if (waiting.count === 0 || waiting.nearestId === null) {
    return null
  }
  const nearestId = waiting.nearestId
  const label = t('tabStrip.waitingChip', '{{count}} waiting', {
    count: waiting.count,
    defaultValue_one: '{{count}} waiting'
  })
  return (
    <button
      type="button"
      data-testid={`tab-strip-waiting-chip-${side}`}
      className="my-auto flex h-5 shrink-0 items-center gap-1 rounded-full bg-agent-question/15 px-1.5 text-2xs leading-none font-medium whitespace-nowrap text-agent-question-text tabular-nums hover:bg-agent-question/25 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring @max-[260px]/tab-strip:hidden"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      title={t(
        side === 'start' ? 'tabStrip.waitingChipStart' : 'tabStrip.waitingChipEnd',
        side === 'start' ? 'Show the waiting tab on the left' : 'Show the waiting tab on the right'
      )}
      onClick={() => {
        const strip = stripRef.current
        const slot = strip ? findTabStripSlot(strip, nearestId) : undefined
        if (strip && slot) {
          revealTabStripSlot(strip, slot)
        }
        onActivateSlot(nearestId)
      }}
    >
      <AgentQuestionIcon className="size-3" />
      {label}
    </button>
  )
}
