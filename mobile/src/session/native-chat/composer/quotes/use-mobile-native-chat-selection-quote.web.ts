import { useSyncExternalStore, type RefObject } from 'react'
import {
  nativeChatRangeText,
  readNativeChatQuotableSelection
} from '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection'

// Showing or hiding the tab resizes the transcript, which would move the text under a finger still
// choosing words; so that waits until no pointer is held and the selection has been still a moment.
// A shown tab only swaps its one-line text, and clearing the selection hides it at once.
const SETTLE_MS = 300
// iOS can hand a touch to its own selection gesture without telling the page it ended.
const POINTER_STALE_MS = 1000

// Read only when the selection changes, not per render: the text depends on layout, and the tab's
// own mount can squeeze the transcript to zero height, which blanks it and unmounts the tab again.
let quote: string | null = null
let pending: string | null = null
const pointers = new Set<number>()
let lastPointerAt = 0
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function publish(): void {
  clearTimeout(timer)
  timer = undefined
  if (quote !== pending) {
    quote = pending
    listeners.forEach((listener) => listener())
  }
}

function settle(): void {
  clearTimeout(timer)
  const held = pointers.size > 0 && Date.now() - lastPointerAt < POINTER_STALE_MS
  timer = setTimeout(held ? settle : publish, SETTLE_MS)
}

function onSelectionChange(): void {
  pending = readQuote()
  const cleared = document.getSelection()?.isCollapsed !== false
  if (cleared || (pending === null) === (quote === null)) {
    publish()
  } else {
    settle()
  }
}

function onPointer(event: PointerEvent): void {
  if (event.type === 'pointerdown') {
    pointers.add(event.pointerId)
  } else if (event.type !== 'pointermove') {
    pointers.delete(event.pointerId)
  } else if (!pointers.has(event.pointerId)) {
    return
  }
  lastPointerAt = Date.now()
  if (pending !== quote) {
    settle()
  }
}

const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange)
  if (listeners.size === 1) {
    pending = readQuote()
    publish()
    document.addEventListener('selectionchange', onSelectionChange)
    for (const type of POINTER_EVENTS) {
      document.addEventListener(type, onPointer, { capture: true, passive: true })
    }
  }
  return () => {
    listeners.delete(onChange)
    // Unwatched selection changes never reach the cache, so a later mount must not render it.
    if (listeners.size === 0) {
      document.removeEventListener('selectionchange', onSelectionChange)
      for (const type of POINTER_EVENTS) {
        document.removeEventListener(type, onPointer, { capture: true })
      }
      clearTimeout(timer)
      timer = undefined
      quote = pending = null
      pointers.clear()
    }
  }
}

const readQuote = (): string | null => readNativeChatQuotableSelection(document.body)?.text ?? null

/** The agent-reply passage the page's selection holds, as desktop's Add to chat reads it; null otherwise. */
export function useMobileNativeChatSelectionQuote(): string | null {
  return useSyncExternalStore(subscribe, () => quote)
}

/** Whether anything inside `body` is selected: only that, since a dragged handle fires this constantly. */
export function useMobileNativeChatHasSelectionIn(body: RefObject<unknown>): boolean {
  return useSyncExternalStore(subscribeToSelection, () => selectedRangeIn(body.current) !== null)
}

/** What is selected inside `body`, as a quote of a drawn reply reads. */
export function readMobileNativeChatSelectionIn(body: unknown): string {
  const range = selectedRangeIn(body)
  return range && body instanceof Element ? nativeChatRangeText(range, body) : ''
}

function subscribeToSelection(onChange: () => void): () => void {
  document.addEventListener('selectionchange', onChange)
  return () => document.removeEventListener('selectionchange', onChange)
}

function selectedRangeIn(body: unknown): Range | null {
  const selection = document.getSelection()
  if (!(body instanceof Element) || !selection || selection.rangeCount === 0) {
    return null
  }
  const range = selection.getRangeAt(0)
  return !range.collapsed && range.intersectsNode(body) ? range : null
}
