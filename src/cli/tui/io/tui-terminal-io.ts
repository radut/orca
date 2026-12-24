// Owns the local terminal: alternate screen, raw input, and putting both back on every way out.
import { ReadStream } from 'node:tty'
import { openWindowsConsoleInput } from '../../accounts/windows-console-input'
import { KeyDecoder, type TuiKey } from './tui-key-decoder'

const ENTER_SCREEN = '\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[?2004h\x1b[2J'
const LEAVE_SCREEN = '\x1b[?2004l\x1b[?7h\x1b[0m\x1b[?25h\x1b[?1049l'
// Long enough for a sequence split across SSH packets, short enough that Escape feels instant.
const ESCAPE_WAIT_MS = 40

export type TuiTerminalEvents = {
  onKeys: (keys: TuiKey[]) => void
  onResize: () => void
  /** The screen was given back (resume, return from another program): repaint every cell. */
  onRepaint: () => void
  /** A signal or the lost terminal ended the session; restore is already done. */
  onTerminate: (signal: NodeJS.Signals) => void
}

type InputStream = NodeJS.ReadStream & { setRawMode?: (mode: boolean) => unknown }

export class TuiTerminalIo {
  private readonly decoder = new KeyDecoder()
  private escapeTimer: NodeJS.Timeout | null = null
  private active = false
  private resumeScreen = false
  private readonly cleanups: (() => void)[] = []
  private disposeInput: (() => void) | null = null

  private constructor(
    private readonly input: InputStream,
    private readonly output: NodeJS.WriteStream,
    private readonly events: TuiTerminalEvents
  ) {}

  /** Null when there is no interactive terminal to own. */
  static open(events: TuiTerminalEvents): TuiTerminalIo | null {
    const output = process.stdout
    if (!output.isTTY) {
      return null
    }
    if (process.stdin.isTTY) {
      return new TuiTerminalIo(process.stdin, output, events)
    }
    // Electron on Windows may hand the CLI a pipe for stdin; the console itself is still there.
    const consoleInput = openWindowsConsoleInput()
    if (consoleInput === 'inherit') {
      return null
    }
    const io = new TuiTerminalIo(new ReadStream(consoleInput.fd), output, events)
    io.disposeInput = consoleInput.dispose
    return io
  }

  get columns(): number {
    return this.output.columns || 80
  }

  get rows(): number {
    return this.output.rows || 24
  }

  write(data: string): void {
    if (this.active) {
      this.output.write(data)
    }
  }

  start(): void {
    const onData = (chunk: Buffer | string) => this.receive(chunk.toString())
    const onResize = () => this.events.onResize()
    this.input.on('data', onData)
    this.output.on('resize', onResize)
    this.cleanups.push(() => {
      this.input.off('data', onData)
      this.output.off('resize', onResize)
    })
    const restoreOnExit = () => this.leave()
    process.on('exit', restoreOnExit)
    this.cleanups.push(() => process.off('exit', restoreOnExit))
    const terminating: NodeJS.Signals[] =
      process.platform === 'win32' ? ['SIGINT', 'SIGTERM'] : ['SIGINT', 'SIGTERM', 'SIGHUP']
    for (const signal of terminating) {
      const handler = () => {
        this.leave()
        this.events.onTerminate(signal)
      }
      process.on(signal, handler)
      this.cleanups.push(() => process.off(signal, handler))
    }
    if (process.platform !== 'win32') {
      const onStop = () => this.suspend()
      const onContinue = () => this.resume()
      process.on('SIGTSTP', onStop)
      process.on('SIGCONT', onContinue)
      this.cleanups.push(() => {
        process.off('SIGTSTP', onStop)
        process.off('SIGCONT', onContinue)
      })
    }
    this.enter()
  }

  /** Ctrl-Z: give the shell its terminal back and stop until `fg`. */
  suspend(): void {
    if (process.platform === 'win32') {
      return
    }
    // Another program may own the screen (a command's output, attach); fg must give it back to that.
    this.resumeScreen = this.active
    this.leave()
    // SIGSTOP cannot be caught, so the SIGTSTP listener above cannot loop.
    process.kill(process.pid, 'SIGSTOP')
  }

  /** Runs `body` on the normal screen with cooked input, then takes the screen back. */
  async runOutside<T>(body: () => Promise<T>): Promise<T> {
    this.leave()
    // Paused input stays in the kernel until the next reader (attach) adds its listener, which
    // an explicit pause() would otherwise block from starting the flow.
    const onListener = (event: string | symbol) => {
      if (event === 'data') {
        this.input.resume()
      }
    }
    this.input.on('newListener', onListener)
    try {
      return await body()
    } finally {
      this.input.off('newListener', onListener)
      this.enter()
    }
  }

  stop(): void {
    this.leave()
    for (const cleanup of this.cleanups.splice(0)) {
      cleanup()
    }
    this.input.pause()
    this.disposeInput?.()
  }

  private resume(): void {
    if (this.resumeScreen) {
      this.resumeScreen = false
      this.enter()
    }
  }

  private enter(): void {
    if (this.active) {
      return
    }
    this.active = true
    this.input.setRawMode?.(true)
    this.input.resume()
    this.output.write(ENTER_SCREEN)
    this.events.onRepaint()
  }

  private leave(): void {
    if (!this.active) {
      return
    }
    this.active = false
    if (this.escapeTimer) {
      clearTimeout(this.escapeTimer)
      this.escapeTimer = null
    }
    try {
      this.output.write(LEAVE_SCREEN)
      this.input.setRawMode?.(false)
    } catch {
      // The terminal may already be gone (SSH hangup); nothing is left to restore.
    }
    this.input.pause()
  }

  private receive(chunk: string): void {
    if (!this.active) {
      return
    }
    if (this.escapeTimer) {
      clearTimeout(this.escapeTimer)
      this.escapeTimer = null
    }
    const keys = this.decoder.feed(chunk)
    if (keys.length > 0) {
      this.events.onKeys(keys)
    }
    if (this.decoder.waiting) {
      this.escapeTimer = setTimeout(() => {
        this.escapeTimer = null
        const late = this.decoder.flush()
        if (late.length > 0) {
          this.events.onKeys(late)
        }
      }, ESCAPE_WAIT_MS)
    }
  }
}
