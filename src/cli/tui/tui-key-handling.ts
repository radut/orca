// Keys to actions: dialogs first, then the panel that has focus, then the global keys.
import type { TuiKey } from './io/tui-key-decoder'
import type { TuiApp } from './tui-app'
import { FILTER_ORDER, isExpanded, nextWaitingKey } from './model/tui-visible-rows'
import { handleDialogKey } from './tui-dialog-keys'
import { openHostPicker } from './actions/tui-host-picker'
import {
  createWorkspace,
  newTerminal,
  openItem,
  sendMessage,
  startAgent,
  stopTurn
} from './actions/tui-actions'

const ALIASES: Record<string, string> = {
  k: 'up',
  j: 'down',
  h: 'left',
  l: 'right',
  g: 'home',
  G: 'end',
  '?': 'f1',
  S: 'f2',
  z: 'f3',
  m: 'f4',
  t: 'f5',
  a: 'f6',
  c: 'f7',
  x: 'f8',
  f: 'f9',
  q: 'f10'
}

function keyName(key: TuiKey): string | null {
  if (key.kind === 'paste') {
    return null
  }
  if (key.kind === 'text') {
    return key.alt ? null : (ALIASES[key.text] ?? key.text)
  }
  if (key.ctrl) {
    return `ctrl-${key.name}`
  }
  return key.name
}

function moveCursor(app: TuiApp, to: number): void {
  const index = Math.max(0, Math.min(app.visible.length - 1, to))
  const row = app.visible[index]
  if (row) {
    app.state.selectedKey = row.key
    app.refreshRows()
  }
}

function cursorIndex(app: TuiApp): number {
  return app.visible.findIndex((row) => row.key === app.state.selectedKey)
}

function setExpanded(app: TuiApp, key: string, open: boolean): void {
  app.state.expanded.set(key, open)
  app.refreshRows()
}

function treeKey(app: TuiApp, name: string): boolean {
  const index = cursorIndex(app)
  const row = app.visible[index]
  const page = Math.max(1, app.treeHeight - 1)
  switch (name) {
    case 'up':
      moveCursor(app, index - 1)
      return true
    case 'down':
      moveCursor(app, index + 1)
      return true
    case 'pageup':
      moveCursor(app, index - page)
      return true
    case 'pagedown':
      moveCursor(app, index + page)
      return true
    case 'home':
      moveCursor(app, 0)
      return true
    case 'end':
      moveCursor(app, app.visible.length - 1)
      return true
    case 'right':
      if (row?.expandable && !row.expanded) {
        setExpanded(app, row.key, true)
      } else if (row?.expanded) {
        moveCursor(app, index + 1)
      }
      return true
    case 'left': {
      if (row?.expanded && app.state.filter === 'all') {
        setExpanded(app, row.key, false)
        return true
      }
      const parent = row ? app.tree.parent.get(row.key) : undefined
      if (parent) {
        app.select(parent)
      }
      return true
    }
    case 'space':
      if (row?.expandable) {
        setExpanded(app, row.key, !isExpanded(row.node, app.state.expanded))
      }
      return true
    case 'enter':
      if (row?.node.kind === 'terminal' || row?.node.kind === 'chat') {
        void openItem(app.actionHost(), row.node)
      } else if (row?.expandable) {
        setExpanded(app, row.key, !isExpanded(row.node, app.state.expanded))
      }
      return true
    default:
      return false
  }
}

function previewKey(app: TuiApp, name: string): boolean {
  const page = Math.max(1, app.treeHeight - 2)
  const scrollBy = (delta: number) => {
    app.state.previewScroll = Math.max(
      0,
      Math.min(app.previewOverflow, app.state.previewScroll + delta)
    )
  }
  // The preview's newest line is at the bottom, so "up" reads further back.
  const bottomAnchored = app.selected?.kind === 'terminal' || app.selected?.kind === 'chat'
  const sign = bottomAnchored ? 1 : -1
  switch (name) {
    case 'up':
      scrollBy(sign)
      return true
    case 'down':
      scrollBy(-sign)
      return true
    case 'pageup':
      scrollBy(sign * page)
      return true
    case 'pagedown':
      scrollBy(-sign * page)
      return true
    case 'home':
      app.state.previewScroll = bottomAnchored ? app.previewOverflow : 0
      return true
    case 'end':
      app.state.previewScroll = bottomAnchored ? 0 : app.previewOverflow
      return true
    case 'enter': {
      const node = app.selected
      if (node) {
        void openItem(app.actionHost(), node)
      }
      return true
    }
    default:
      return false
  }
}

export function handleTuiKey(app: TuiApp, key: TuiKey): void {
  if (app.state.dialog) {
    handleDialogKey(app, key)
    return
  }
  const name = keyName(key)
  if (!name) {
    return
  }
  if (app.state.focus === 'tree' ? treeKey(app, name) : previewKey(app, name)) {
    return
  }
  const node = app.selected
  const host = app.actionHost()
  switch (name) {
    case 'tab':
      app.state.focus = app.state.focus === 'tree' ? 'preview' : 'tree'
      app.refreshRows()
      return
    case 'f1':
      app.openDialog({ kind: 'help', scroll: 0 })
      return
    case 'f2':
      void openHostPicker(app)
      return
    case 'f3':
      app.state.zoomed = !app.state.zoomed
      app.refreshRows()
      return
    case 'f9': {
      const next = FILTER_ORDER[(FILTER_ORDER.indexOf(app.state.filter) + 1) % FILTER_ORDER.length]
      app.state.filter = next ?? 'all'
      app.refreshRows()
      return
    }
    case 'f10':
    case 'ctrl-c':
      app.quit(0)
      return
    case 'ctrl-z':
      app.suspend()
      return
    case 'ctrl-l':
      app.repaintAll()
      return
    case '/':
    case 'ctrl-p':
      app.openDialog({ kind: 'jump', query: '', selected: 0 })
      return
    case 'n': {
      const next = nextWaitingKey(app.tree, app.state.selectedKey)
      if (next) {
        app.select(next)
      } else {
        app.notify('Nothing waits for you right now.')
      }
      return
    }
    case 'r':
      void app.feed.refreshNow().then(
        () => app.notify('Reloaded.'),
        (error: unknown) =>
          app.notify(String(error instanceof Error ? error.message : error), 'error')
      )
      return
  }
  if (!node) {
    return
  }
  switch (name) {
    case 'f4':
      sendMessage(host, node)
      return
    case 'f5':
      void newTerminal(host, node)
      return
    case 'f6':
      void startAgent(host, node)
      return
    case 'f7':
      createWorkspace(host, node)
      return
    case 'f8':
      stopTurn(host, node)
  }
}
