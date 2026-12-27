import { describe, expect, it } from 'vitest'
import { KeyDecoder, type TuiKey } from './tui-key-decoder'

function decodeInChunks(chunks: string[]): TuiKey[] {
  const decoder = new KeyDecoder()
  const keys = chunks.flatMap((chunk) => decoder.feed(chunk))
  return [...keys, ...decoder.flush()]
}

describe('KeyDecoder', () => {
  it('decodes the same keys however a slow link splits the bytes', () => {
    const input = '\x1b[A\x1bOP\x1b[21~\x1b[1;5C\x1b[[Bq\x1b[200~a\x1b[Bb\x1b[201~\r\x1b'
    const expected: TuiKey[] = [
      { kind: 'key', name: 'up' },
      { kind: 'key', name: 'f1' },
      { kind: 'key', name: 'f10' },
      { kind: 'key', name: 'right', ctrl: true },
      { kind: 'key', name: 'f2' },
      { kind: 'text', text: 'q' },
      // A paste is text, even when it holds an arrow key's bytes.
      { kind: 'paste', text: 'a\x1b[Bb' },
      { kind: 'key', name: 'enter' },
      { kind: 'key', name: 'escape' }
    ]
    expect(decodeInChunks([input])).toEqual(expected)
    for (let split = 1; split < input.length; split += 1) {
      expect(decodeInChunks([input.slice(0, split), input.slice(split)])).toEqual(expected)
    }
  })
})
