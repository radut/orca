// Raw terminal bytes to keys: xterm, VT220, Linux console and Windows Terminal sequences.

export type TuiKey =
  | { kind: 'key'; name: string; ctrl?: boolean; alt?: boolean; shift?: boolean }
  | { kind: 'text'; text: string; alt?: boolean }
  | { kind: 'paste'; text: string }

const TILDE_KEYS: Record<string, string> = {
  '1': 'home',
  '2': 'insert',
  '3': 'delete',
  '4': 'end',
  '5': 'pageup',
  '6': 'pagedown',
  '7': 'home',
  '8': 'end',
  '11': 'f1',
  '12': 'f2',
  '13': 'f3',
  '14': 'f4',
  '15': 'f5',
  '17': 'f6',
  '18': 'f7',
  '19': 'f8',
  '20': 'f9',
  '21': 'f10',
  '23': 'f11',
  '24': 'f12'
}

const FINAL_KEYS: Record<string, string> = {
  A: 'up',
  B: 'down',
  C: 'right',
  D: 'left',
  H: 'home',
  F: 'end',
  P: 'f1',
  Q: 'f2',
  R: 'f3',
  S: 'f4',
  Z: 'tab'
}

const PASTE_START = '\x1b[200~'
const PASTE_END = '\x1b[201~'
// A CSI or SS3 sequence, or the Linux console's ESC [ [ A..E function keys.
// oxlint-disable-next-line no-control-regex -- matching escape sequences is the point.
const SEQUENCE = /^\x1b(?:\[\[([A-E])|\[([0-9;]*)([~A-Za-z])|O([A-Za-z]))/

function withModifiers(name: string, modifier: number | undefined): TuiKey {
  const bits = modifier && modifier > 1 ? modifier - 1 : 0
  return {
    kind: 'key',
    name,
    ...(bits & 1 ? { shift: true } : {}),
    ...(bits & 2 ? { alt: true } : {}),
    ...(bits & 4 ? { ctrl: true } : {})
  }
}

function controlKey(code: number): TuiKey | null {
  if (code === 13 || code === 10) {
    return { kind: 'key', name: 'enter' }
  }
  if (code === 9) {
    return { kind: 'key', name: 'tab' }
  }
  if (code === 127 || code === 8) {
    return { kind: 'key', name: 'backspace' }
  }
  if (code === 0) {
    return { kind: 'key', name: 'space', ctrl: true }
  }
  if (code < 27) {
    return { kind: 'key', name: String.fromCharCode(code + 96), ctrl: true }
  }
  return null
}

export class KeyDecoder {
  private pending = ''
  private paste: string | null = null

  /** Whether a lone ESC waits for the rest of a sequence; call flush() after a short pause. */
  get waiting(): boolean {
    return this.pending.length > 0 && this.paste === null
  }

  feed(chunk: string): TuiKey[] {
    this.pending += chunk
    return this.drain(false)
  }

  flush(): TuiKey[] {
    return this.drain(true)
  }

  private drain(final: boolean): TuiKey[] {
    const keys: TuiKey[] = []
    while (this.pending.length > 0) {
      if (this.paste !== null) {
        const end = this.pending.indexOf(PASTE_END)
        if (end === -1) {
          // Keep a tail that may be the start of the end marker split across packets.
          let keep = Math.min(PASTE_END.length - 1, this.pending.length)
          while (keep > 0 && !PASTE_END.startsWith(this.pending.slice(-keep))) {
            keep -= 1
          }
          this.paste += this.pending.slice(0, this.pending.length - keep)
          this.pending = this.pending.slice(this.pending.length - keep)
          break
        }
        keys.push({ kind: 'paste', text: this.paste + this.pending.slice(0, end) })
        this.pending = this.pending.slice(end + PASTE_END.length)
        this.paste = null
        continue
      }
      if (this.pending.startsWith(PASTE_START)) {
        this.pending = this.pending.slice(PASTE_START.length)
        this.paste = ''
        continue
      }
      const consumed = this.decodeOne(keys, final)
      if (consumed === 0) {
        break
      }
      this.pending = this.pending.slice(consumed)
    }
    return keys
  }

  private decodeOne(keys: TuiKey[], final: boolean): number {
    const input = this.pending
    if (input[0] !== '\x1b') {
      const code = input.charCodeAt(0)
      const control = controlKey(code)
      if (control) {
        keys.push(control)
        return 1
      }
      if (code < 32 || (code >= 0x80 && code < 0xa0)) {
        return 1
      }
      const char = String.fromCodePoint(input.codePointAt(0) ?? 32)
      keys.push(char === ' ' ? { kind: 'key', name: 'space' } : { kind: 'text', text: char })
      return char.length
    }
    if (input.length === 1) {
      if (!final) {
        return 0
      }
      keys.push({ kind: 'key', name: 'escape' })
      return 1
    }
    const match = SEQUENCE.exec(input)
    if (match) {
      keys.push(this.sequenceKey(match))
      return match[0].length
    }
    // An unfinished CSI/SS3 waits for more bytes unless the pause says it is all there is.
    // oxlint-disable-next-line no-control-regex -- an escape sequence prefix.
    if (!final && /^\x1b(?:\[[0-9;[]*|O)$/.test(input)) {
      return 0
    }
    if (input[1] === '[' || input[1] === 'O') {
      keys.push({ kind: 'key', name: 'escape' })
      return 1
    }
    const next = input.slice(1)
    const control = controlKey(next.charCodeAt(0))
    if (control && control.kind === 'key') {
      keys.push({ ...control, alt: true })
      return 2
    }
    if (next[0] === '\x1b') {
      keys.push({ kind: 'key', name: 'escape' })
      return 1
    }
    const char = String.fromCodePoint(next.codePointAt(0) ?? 32)
    keys.push({ kind: 'text', text: char, alt: true })
    return 1 + char.length
  }

  private sequenceKey(match: RegExpExecArray): TuiKey {
    if (match[1]) {
      return { kind: 'key', name: `f${'ABCDE'.indexOf(match[1]) + 1}` }
    }
    if (match[4]) {
      return { kind: 'key', name: FINAL_KEYS[match[4]] ?? 'unknown' }
    }
    const params = (match[2] ?? '').split(';')
    const modifier = params[1] ? Number(params[1]) : undefined
    const final = match[3] ?? ''
    if (final === '~') {
      return withModifiers(TILDE_KEYS[params[0] ?? ''] ?? 'unknown', modifier)
    }
    if (final === 'Z') {
      return { kind: 'key', name: 'tab', shift: true }
    }
    return withModifiers(FINAL_KEYS[final] ?? 'unknown', modifier)
  }
}
