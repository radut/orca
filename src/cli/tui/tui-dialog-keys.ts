// Keys while a dialog is open; nothing reaches the panels until it closes.
import type { TuiKey } from './io/tui-key-decoder'
import type { TuiApp } from './tui-app'
import { graphemes } from './render/tui-text-width'
import { cleanLine } from './render/tui-text-sanitize'

const MAX_INPUT = 4000

function edit(value: string, key: TuiKey): string | null {
  if (key.kind === 'text' && !key.alt) {
    return `${value}${key.text}`.slice(0, MAX_INPUT)
  }
  if (key.kind === 'paste') {
    return `${value}${cleanLine(key.text)}`.slice(0, MAX_INPUT)
  }
  if (key.kind === 'key' && key.name === 'space' && !key.ctrl) {
    return `${value} `
  }
  if (key.kind === 'key' && key.name === 'backspace') {
    return graphemes(value).slice(0, -1).join('')
  }
  if (key.kind === 'key' && key.ctrl && key.name === 'u') {
    return ''
  }
  return null
}

function named(key: TuiKey): string {
  if (key.kind === 'key') {
    return key.ctrl ? `ctrl-${key.name}` : key.name
  }
  return key.kind === 'text' ? key.text : ''
}

export function handleDialogKey(app: TuiApp, key: TuiKey): void {
  const dialog = app.state.dialog
  if (!dialog) {
    return
  }
  const name = named(key)
  if (name === 'escape' || name === 'ctrl-c' || name === 'f10') {
    app.openDialog(null)
    return
  }
  switch (dialog.kind) {
    case 'help':
      if (name === 'up' || name === 'k') {
        dialog.scroll = Math.max(0, dialog.scroll - 1)
      } else if (name === 'down' || name === 'j') {
        dialog.scroll += 1
      } else {
        app.openDialog(null)
      }
      return
    case 'confirm':
      if (name === 'y' || name === 'Y') {
        app.openDialog(null)
        dialog.onYes()
      } else if (name === 'n' || name === 'N' || name === 'enter' || name === 'q') {
        app.openDialog(null)
      }
      return
    case 'input': {
      if (name === 'enter') {
        app.openDialog(null)
        dialog.onSubmit(dialog.value)
        return
      }
      const next = edit(dialog.value, key)
      if (next !== null) {
        dialog.value = next
      }
      return
    }
    case 'choose':
      if (name === 'up') {
        dialog.selected = Math.max(0, dialog.selected - 1)
      } else if (name === 'down') {
        dialog.selected = Math.min(dialog.choices.length - 1, dialog.selected + 1)
      } else if (name === 'enter') {
        const choice = dialog.choices[dialog.selected]
        app.openDialog(null)
        if (choice) {
          dialog.onChoose(choice.value)
        }
      }
      return
    case 'jump': {
      const results = app.jumpResults()
      if (name === 'up' || name === 'ctrl-p') {
        dialog.selected = Math.max(0, dialog.selected - 1)
      } else if (name === 'down' || name === 'ctrl-n' || name === 'tab') {
        dialog.selected = Math.min(results.length - 1, dialog.selected + 1)
      } else if (name === 'enter') {
        const chosen = results[dialog.selected]
        app.openDialog(null)
        if (chosen) {
          app.state.focus = 'tree'
          app.select(chosen.key)
        }
      } else {
        const next = edit(dialog.query, key)
        if (next !== null) {
          dialog.query = next
          dialog.selected = 0
        }
      }
    }
  }
}
