// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { dispatchAppMenuPasteEvent } from '@/lib/clipboard/menu/app-menu-paste'
import { useNativeChatPasteBridge } from './use-native-chat-paste-bridge'

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

/** A chat whose answer input would take an unowned paste, with its run terminal focused. */
function focusRunTerminal(): HTMLTextAreaElement {
  const root = document.createElement('div')
  root.dataset.nativeChatRoot = 'true'
  const run = document.createElement('div')
  run.setAttribute('data-native-chat-code-run-terminal', '')
  const xtermTextarea = document.createElement('textarea')
  xtermTextarea.className = 'xterm-helper-textarea'
  run.append(xtermTextarea)
  const answer = document.createElement('input')
  root.append(run, answer)
  document.body.append(root)
  renderHook(() =>
    useNativeChatPasteBridge({
      rootRef: { current: root },
      composerRef: { current: null },
      questionAnswerInputRef: { current: answer }
    })
  )
  xtermTextarea.focus()
  return xtermTextarea
}

it('leaves app-menu paste in a run terminal unclaimed for its PTY', () => {
  focusRunTerminal()

  expect(dispatchAppMenuPasteEvent(window, 'paste')).toBe(false)
  expect(dispatchAppMenuPasteEvent(window, 'paste-and-match-style')).toBe(false)
})

it('leaves a native paste into a run terminal to xterm', () => {
  const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true })

  focusRunTerminal().dispatchEvent(paste)

  expect(paste.defaultPrevented).toBe(false)
})
