// Wires the pieces: terminal io, live data, preview reads, key handling and drawing.
import type { RuntimeClient } from '../runtime/client'
import { TuiTerminalIo } from './io/tui-terminal-io'
import type { TuiKey } from './io/tui-key-decoder'
import { FrameWriter } from './render/tui-frame-writer'
import { buildTheme, detectCapabilities, type TuiTheme } from './render/tui-theme'
import {
  initialTuiState,
  type TuiConnection,
  type TuiDialog,
  type TuiState
} from './model/tui-state'
import { buildTuiTree, type TuiNode, type TuiTree } from './model/tui-tree'
import { ancestorsOf, visibleRows, type TuiRow } from './model/tui-visible-rows'
import { jumpCandidates, rankCandidates } from './model/tui-fuzzy'
import { TuiLiveFeed } from './data/tui-live-feed'
import { TuiPreviewSource } from './data/tui-preview-source'
import type { TuiSnapshot } from './data/tui-snapshot'
import { drawFrame } from './view/tui-draw-frame'
import type { TuiActionHost } from './actions/tui-actions'
import { handleTuiKey } from './tui-key-handling'

const NOTICE_MS = 6000
const JUMP_LIMIT = 50
const EMPTY_TREE: TuiTree = { nodes: new Map(), children: new Map([['', []]]), parent: new Map() }

export type TuiAppOptions = {
  client: RuntimeClient
  cwd: string
  hostLabel: string
  ascii: boolean
}

export class TuiApp {
  readonly state: TuiState
  tree: TuiTree = EMPTY_TREE
  visible: TuiRow[] = []
  client: RuntimeClient
  readonly theme: TuiTheme
  readonly feed: TuiLiveFeed
  readonly preview: TuiPreviewSource
  private io: TuiTerminalIo | null = null
  private writer: FrameWriter | null = null
  private drawQueued = false
  private outsideDepth = 0
  private loaded = false
  private lastIndex = 0
  private noticeTimer: NodeJS.Timeout | null = null
  treeHeight = 1
  previewOverflow = 0
  private finish: (code: number) => void = () => {}

  constructor(private readonly options: TuiAppOptions) {
    this.client = options.client
    this.state = initialTuiState(options.hostLabel)
    this.theme = buildTheme(detectCapabilities(process.env, process.platform, options.ascii))
    this.preview = new TuiPreviewSource(this.client, () => this.requestDraw())
    this.feed = new TuiLiveFeed(this.client, {
      onSnapshot: (snapshot) => this.applySnapshot(snapshot),
      onConnection: (state, detail) => this.setConnection(state, detail)
    })
  }

  /** Null when there is no terminal to draw on; otherwise resolves with the exit code on quit. */
  run(): Promise<number> | null {
    const io = TuiTerminalIo.open({
      onKeys: (keys) => this.onKeys(keys),
      onResize: () => this.requestDraw(),
      onRepaint: () => {
        this.writer?.invalidate()
        this.requestDraw()
      },
      onTerminate: (signal) => this.quit(signal === 'SIGINT' ? 130 : 129)
    })
    if (!io) {
      return null
    }
    this.io = io
    this.writer = new FrameWriter((data) => io.write(data), this.theme.caps)
    const done = new Promise<number>((resolve) => {
      this.finish = resolve
    })
    io.start()
    this.feed.start()
    return done
  }

  quit(code = 0): void {
    this.feed.stop()
    this.preview.dispose()
    if (this.noticeTimer) {
      clearTimeout(this.noticeTimer)
    }
    this.io?.stop()
    this.finish(code)
  }

  suspend(): void {
    this.io?.suspend()
  }

  get selected(): TuiNode | null {
    return this.state.selectedKey ? (this.tree.nodes.get(this.state.selectedKey) ?? null) : null
  }

  requestDraw(): void {
    if (this.drawQueued || this.outsideDepth > 0) {
      return
    }
    this.drawQueued = true
    setImmediate(() => {
      this.drawQueued = false
      this.draw()
    })
  }

  repaintAll(): void {
    this.writer?.invalidate()
    this.requestDraw()
  }

  notify(text: string, tone: 'info' | 'error' = 'info'): void {
    this.state.notice = { text, tone, until: Date.now() + NOTICE_MS }
    if (this.noticeTimer) {
      clearTimeout(this.noticeTimer)
    }
    this.noticeTimer = setTimeout(() => {
      this.state.notice = null
      this.requestDraw()
    }, NOTICE_MS)
    this.requestDraw()
  }

  openDialog(dialog: TuiDialog | null): void {
    this.state.dialog = dialog
    this.requestDraw()
  }

  /** Moves the cursor to `key`, opening every row above it. */
  select(key: string): void {
    if (!this.tree.nodes.has(key)) {
      return
    }
    for (const ancestor of ancestorsOf(this.tree, key)) {
      this.state.expanded.set(ancestor, true)
    }
    if (this.state.filter !== 'all' && this.tree.nodes.get(key)?.status !== this.state.filter) {
      this.state.filter = 'all'
    }
    this.state.selectedKey = key
    this.refreshRows()
  }

  /** Recomputes the visible rows and keeps the cursor on a row that exists, scrolled into view. */
  refreshRows(): void {
    this.visible = visibleRows(this.tree, this.state.expanded, this.state.filter)
    let index = this.visible.findIndex((row) => row.key === this.state.selectedKey)
    if (index === -1 && this.state.selectedKey) {
      // A vanished row hands the cursor to its nearest listed ancestor, else to the same place.
      const fallback = ancestorsOf(this.tree, this.state.selectedKey).find((key) =>
        this.visible.some((row) => row.key === key)
      )
      index = fallback ? this.visible.findIndex((row) => row.key === fallback) : -1
    }
    if (index === -1) {
      index = Math.min(this.lastIndex, this.visible.length - 1)
    }
    const row = this.visible[index]
    const changed = row?.key !== this.state.selectedKey
    this.state.selectedKey = row?.key ?? null
    this.lastIndex = Math.max(0, index)
    const height = Math.max(1, this.treeHeight)
    if (index < this.state.treeScroll) {
      this.state.treeScroll = Math.max(0, index)
    } else if (index >= this.state.treeScroll + height) {
      this.state.treeScroll = index - height + 1
    }
    this.state.treeScroll = Math.max(
      0,
      Math.min(this.state.treeScroll, this.visible.length - height)
    )
    if (changed) {
      this.state.previewScroll = 0
    }
    this.preview.show(this.selected)
    this.requestDraw()
  }

  jumpResults() {
    const dialog = this.state.dialog
    return dialog?.kind === 'jump'
      ? rankCandidates(jumpCandidates(this.tree), dialog.query, JUMP_LIMIT)
      : []
  }

  actionHost(): TuiActionHost {
    return {
      client: () => this.client,
      cwd: this.options.cwd,
      tree: () => this.tree,
      openDialog: (dialog) => this.openDialog(dialog),
      notify: (text, tone) => this.notify(text, tone),
      outside: (body) => this.outside(body),
      refresh: () => this.feed.refreshNow(),
      select: (key) => this.select(key)
    }
  }

  switchHost(client: RuntimeClient, label: string): void {
    this.client = client
    this.state.hostLabel = label
    this.state.selectedKey = null
    this.state.expanded.clear()
    this.tree = EMPTY_TREE
    this.loaded = false
    this.preview.setClient(client)
    this.feed.switchClient(client)
    this.refreshRows()
  }

  private async outside<T>(body: () => Promise<T>): Promise<T> {
    if (!this.io) {
      return body()
    }
    this.outsideDepth += 1
    this.preview.setPaused(true)
    try {
      return await this.io.runOutside(body)
    } finally {
      this.outsideDepth -= 1
      this.preview.setPaused(false)
      this.repaintAll()
    }
  }

  private applySnapshot(snapshot: TuiSnapshot): void {
    this.tree = buildTuiTree(snapshot)
    this.loaded = true
    if (snapshot.terminalsUnavailable && !this.state.notice) {
      this.notify(`Terminals could not be listed: ${snapshot.terminalsUnavailable}`, 'error')
    }
    this.refreshRows()
    // Terminal screens re-read on their own clock; a chat changes when its row does.
    if (this.selected?.kind === 'chat') {
      this.preview.refresh()
    }
  }

  private setConnection(state: TuiConnection, detail?: string): void {
    const previous = this.state.connection
    this.state.connection = state
    if (state === 'lost' && previous !== 'lost') {
      this.notify(
        `Lost the connection to Orca${detail ? `: ${detail}` : ''}. Reconnecting…`,
        'error'
      )
    } else if (state === 'live' && previous === 'lost') {
      this.notify('Reconnected to Orca.')
    }
    this.requestDraw()
  }

  private onKeys(keys: TuiKey[]): void {
    for (const key of keys) {
      handleTuiKey(this, key)
    }
    this.requestDraw()
  }

  private draw(): void {
    if (!this.io || !this.writer) {
      return
    }
    const output = drawFrame(
      {
        cols: this.io.columns,
        rows: this.io.rows,
        state: this.state,
        tree: this.tree,
        visible: this.visible,
        selected: this.selected,
        preview: this.preview.content,
        jumpResults: this.jumpResults(),
        waitingCount: [...this.tree.nodes.values()].filter(
          (node) => (node.kind === 'terminal' || node.kind === 'chat') && node.status === 'waiting'
        ).length,
        loaded: this.loaded
      },
      this.theme
    )
    this.previewOverflow = output.previewOverflow
    if (output.treeHeight > 0 && output.treeHeight !== this.treeHeight) {
      this.treeHeight = output.treeHeight
      this.refreshRows()
      return
    }
    this.writer.draw(output.grid)
  }
}
