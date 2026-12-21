// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { useMobileNativeChatSelectionQuote } from './use-mobile-native-chat-selection-quote.web'

const page = vi.hoisted((): { selected: string | null } => ({ selected: null }))

// A selection's text depends on layout: once the tab squeezes the transcript to zero height,
// Chromium reads the same selection as empty.
vi.mock(
  '../../../../../../src/shared/native-chat/input/quotes/native-chat-quote-selection',
  () => ({
    readNativeChatQuotableSelection: () =>
      page.selected === null || document.querySelector('[data-testid="quote-tab"]')
        ? null
        : { text: page.selected }
  })
)

function QuoteTab() {
  const quote = useMobileNativeChatSelectionQuote()
  return quote === null ? null : <div data-testid="quote-tab">{quote}</div>
}

it('keeps offering a quote whose text its own tab hides from layout', () => {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  act(() => root.render(<QuoteTab />))
  expect(container.textContent).toBe('')
  page.selected = 'the passage'
  act(() => {
    document.dispatchEvent(new Event('selectionchange'))
  })
  expect(container.textContent).toBe('the passage')
  act(() => root.unmount())
})

it('waits for the pointer to lift and the selection to settle before offering a quote, then clears at once', () => {
  vi.useFakeTimers()
  page.selected = null
  const container = document.createElement('div')
  const words = document.createElement('p')
  words.textContent = 'the final passage'
  document.body.append(container, words)
  const root = createRoot(container)
  act(() => root.render(<QuoteTab />))
  const pointer = (type: string) => {
    act(() => {
      document.dispatchEvent(new PointerEvent(type, { pointerId: 1 }))
    })
  }
  const select = (text: string | null) => {
    act(() => {
      page.selected = null
      const range = document.createRange()
      range.selectNodeContents(words)
      document.getSelection()!.removeAllRanges()
      if (text !== null) {
        document.getSelection()!.addRange(range)
      }
      page.selected = text
      document.dispatchEvent(new Event('selectionchange'))
    })
  }
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  pointer('pointerdown')
  select('the')
  wait(900)
  expect(container.textContent).toBe('')
  pointer('pointerup')
  wait(200)
  select('the final passage')
  wait(200)
  expect(container.textContent).toBe('')
  wait(200)
  expect(container.textContent).toBe('the final passage')
  select(null)
  expect(container.textContent).toBe('')
  act(() => root.unmount())
  words.remove()
  vi.useRealTimers()
})

it('does not render a quote cached before the last tab unmounted', () => {
  const rendered: (string | null)[] = []
  function RecordingTab() {
    const quote = useMobileNativeChatSelectionQuote()
    rendered.push(quote)
    return null
  }
  const root = createRoot(document.createElement('div'))
  page.selected = 'old passage'
  act(() => root.render(<RecordingTab />))
  act(() => root.render(null))
  page.selected = null
  rendered.length = 0
  act(() => root.render(<RecordingTab />))
  expect(rendered).not.toContain('old passage')
  act(() => root.unmount())
})
