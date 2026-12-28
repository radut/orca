// Reads what the right panel shows for a terminal or chat, and keeps the visible one current.
import type { RuntimeClient } from '../../runtime/client'
import type { RuntimeTerminalRead } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import type { AgentReadResult } from '../../../shared/agent-conversations/agent-conversation-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../shared/agent-session/identity/orca-session-address-prefix'
import type { TuiNode } from '../model/tui-tree'
import { cleanRow } from '../render/tui-text-sanitize'
import { chatPreviewLines, type PreviewLine } from './tui-preview-lines'
import { errorMessage } from '../../../shared/errors/error-message'

export type TuiPreviewContent = {
  key: string
  lines: PreviewLine[]
  /** Terminal screens keep their rows; chat text wraps to the panel. */
  wrap: boolean
  loading: boolean
  error?: string
  note?: string
}

// A screen that keeps changing is re-read quickly; a quiet one backs off.
const TERMINAL_FAST_MS = 1000
const TERMINAL_SLOW_MS = 5000
const SCREEN_ROWS = 200
const CHAT_ENTRIES = 30

type ReadableNode = Extract<TuiNode, { kind: 'terminal' | 'chat' }>

export class TuiPreviewSource {
  private current: TuiPreviewContent | null = null
  private node: ReadableNode | null = null
  private timer: NodeJS.Timeout | null = null
  private generation = 0
  private lastScreen = ''
  private quietReads = 0
  private paused = false
  private loading = false
  private again = false

  constructor(
    private client: RuntimeClient,
    private readonly onChange: () => void
  ) {}

  get content(): TuiPreviewContent | null {
    return this.current
  }

  setClient(client: RuntimeClient): void {
    this.client = client
    this.show(null)
  }

  /** Shows `node`; null for nodes whose preview needs no read. */
  show(node: TuiNode | null): void {
    const readable: ReadableNode | null =
      node && (node.kind === 'terminal' || node.kind === 'chat') ? node : null
    if (readable && this.node?.key === readable.key) {
      this.node = readable
      return
    }
    this.clearTimer()
    this.generation += 1
    this.node = readable
    this.lastScreen = ''
    this.quietReads = 0
    this.current = readable
      ? { key: readable.key, lines: [], wrap: readable.kind === 'chat', loading: true }
      : null
    if (readable) {
      void this.load()
    }
  }

  /** The live feed saw the shown item's workspace change. */
  refresh(): void {
    if (this.node && !this.paused) {
      this.clearTimer()
      void this.load()
    }
  }

  /** While another program owns the terminal, nothing is shown, so nothing is read. */
  setPaused(paused: boolean): void {
    this.paused = paused
    if (paused) {
      this.clearTimer()
    } else {
      this.refresh()
    }
  }

  dispose(): void {
    this.clearTimer()
    this.generation += 1
    this.node = null
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private async load(): Promise<void> {
    // One read at a time; a request during it runs once it ends, so timers never pile up.
    if (this.loading) {
      this.again = true
      return
    }
    const node = this.node
    const generation = this.generation
    if (!node) {
      return
    }
    this.loading = true
    let next: TuiPreviewContent
    try {
      next = node.kind === 'terminal' ? await this.readTerminal(node) : await this.readChat(node)
    } catch (error) {
      next = {
        key: node.key,
        lines: this.current?.key === node.key ? this.current.lines : [],
        wrap: node.kind === 'chat',
        loading: false,
        error: errorMessage(error)
      }
    } finally {
      this.loading = false
    }
    if (this.again) {
      this.again = false
      this.clearTimer()
      void this.load()
      return
    }
    if (generation !== this.generation) {
      return
    }
    this.current = next
    this.onChange()
    if (node.kind === 'terminal' && !this.paused) {
      const delay = this.quietReads > 3 ? TERMINAL_SLOW_MS : TERMINAL_FAST_MS
      this.clearTimer()
      this.timer = setTimeout(() => {
        this.timer = null
        void this.load()
      }, delay)
    }
  }

  private async readTerminal(
    node: Extract<TuiNode, { kind: 'terminal' }>
  ): Promise<TuiPreviewContent> {
    const response = await this.client.call<{ terminal: RuntimeTerminalRead }>('terminal.read', {
      terminal: node.terminal.handle,
      screen: true,
      limit: SCREEN_ROWS
    })
    const read = response.result.terminal
    const screen = read.tail.join('\n')
    this.quietReads = screen === this.lastScreen ? this.quietReads + 1 : 0
    this.lastScreen = screen
    return {
      key: node.key,
      lines: read.tail.map((text) => ({ text: cleanRow(text), tone: 'normal' as const })),
      wrap: false,
      loading: false,
      ...(read.source === 'screen'
        ? {}
        : { note: 'This host cannot read the rendered screen; showing recent output.' })
    }
  }

  private async readChat(node: Extract<TuiNode, { kind: 'chat' }>): Promise<TuiPreviewContent> {
    const { orcaSessionId, row } = node.chat
    if (!orcaSessionId) {
      return {
        key: node.key,
        lines: chatPreviewLines(null, row.lastAssistantMessage),
        wrap: true,
        loading: false,
        note: 'This chat has no Orca session ID yet; showing its last reply.'
      }
    }
    const response = await this.client.call<AgentReadResult>('agent.read', {
      id: `${ORCA_SESSION_ADDRESS_PREFIX}${orcaSessionId}`,
      limit: CHAT_ENTRIES
    })
    return {
      key: node.key,
      lines: chatPreviewLines(response.result, row.lastAssistantMessage),
      wrap: true,
      loading: false
    }
  }
}
