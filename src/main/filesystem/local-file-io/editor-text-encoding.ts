import { isUtf8 } from 'node:buffer'
import { getDiskBaselineSignature } from '#shared/file-write/disk-baseline-signature'
import { isBinaryBuffer } from '#shared/file-preview/binary-buffer'
import { BYTE_ORDER_MARK, hasUtf16ByteOrderMark } from '#shared/text/byte-order-mark'
import { decodeLegacyText } from '../../git/source-control/diffs/git-diff-text-encoding'
import { diskSignatureOfUtf16Text } from './utf16-disk-signature'

/** Encodings besides UTF-8 that an editor tab reads and saves back unchanged. */
export type EditorTextEncoding = 'utf16le' | 'utf16be' | 'windows1252' | 'iso88591'

type LatinEncoding = Extract<EditorTextEncoding, 'windows1252' | 'iso88591'>

let windows1252Bytes: Map<number, number> | undefined

// WHATWG windows-1252 maps all 256 bytes to distinct characters, so the inverse is exact.
function windows1252ByteMap(): Map<number, number> {
  if (!windows1252Bytes) {
    const bytes = Uint8Array.from({ length: 256 }, (_, byte) => byte)
    const chars = new TextDecoder('windows-1252').decode(bytes)
    windows1252Bytes = new Map(Array.from(chars, (char, byte) => [char.charCodeAt(0), byte]))
  }
  return windows1252Bytes
}

// Every byte decodes and re-encodes exactly, so even a wrong weak guess saves untouched text back unchanged.
const LATIN_GUESS_CONFIDENCE = 10

/** Text detected as Latin-1 or Windows-1252; other guesses stay unsaveable rather than risk a wrong one. */
export async function readLatinText(
  buffer: Buffer
): Promise<{ content: string; encoding: LatinEncoding } | undefined> {
  if (isUtf8(buffer) || isBinaryBuffer(buffer) || hasUtf16ByteOrderMark(buffer)) {
    return undefined
  }
  const decoded = await decodeLegacyText(buffer, {}, LATIN_GUESS_CONFIDENCE)
  return decoded?.encoding === 'windows1252' || decoded?.encoding === 'iso88591'
    ? { content: decoded.text, encoding: decoded.encoding }
    : undefined
}

/** The non-UTF-8 encoding an editor read `buffer` in, the baseline of that text, and whether re-encoding it restores these bytes. */
export async function editorLegacyEncoding(
  buffer: Buffer
): Promise<{ encoding: EditorTextEncoding; signature: string; lossless: boolean } | undefined> {
  if (hasUtf16ByteOrderMark(buffer)) {
    const signature = await diskSignatureOfUtf16Text(buffer)
    const encoding = buffer[0] === 0xff ? 'utf16le' : 'utf16be'
    return signature === undefined
      ? undefined
      : { encoding, signature, lossless: isWellFormedUtf16(buffer, encoding) }
  }
  const latin = await readLatinText(buffer)
  return (
    latin && {
      encoding: latin.encoding,
      signature: getDiskBaselineSignature(latin.content),
      lossless: true
    }
  )
}

/** `content` in `encoding`, with the UTF-16 BOM; undefined when a character has no byte in it. */
export function encodeEditorText(
  content: string,
  encoding: EditorTextEncoding
): Buffer | undefined {
  if (encoding === 'utf16le' || encoding === 'utf16be') {
    const bytes = Buffer.from(BYTE_ORDER_MARK + content, 'utf16le')
    return encoding === 'utf16be' ? bytes.swap16() : bytes
  }
  const windows1252 = windows1252ByteMap()
  const bytes = Buffer.allocUnsafe(content.length)
  for (let index = 0; index < content.length; index++) {
    const code = content.charCodeAt(index)
    const byte = encoding === 'iso88591' ? (code <= 0xff ? code : undefined) : windows1252.get(code)
    if (byte === undefined) {
      return undefined
    }
    bytes[index] = byte
  }
  return bytes
}

// The decoder turns an odd last byte or a lone surrogate into U+FFFD, which would be saved in its place.
function isWellFormedUtf16(buffer: Buffer, encoding: 'utf16le' | 'utf16be'): boolean {
  if (buffer.length % 2 !== 0) {
    return false
  }
  const unitAt =
    encoding === 'utf16le' ? buffer.readUInt16LE.bind(buffer) : buffer.readUInt16BE.bind(buffer)
  for (let offset = 2; offset < buffer.length; offset += 2) {
    const unit = unitAt(offset)
    if (unit >= 0xdc00 && unit <= 0xdfff) {
      return false
    }
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = offset + 2 < buffer.length ? unitAt(offset + 2) : 0
      if (next < 0xdc00 || next > 0xdfff) {
        return false
      }
      offset += 2
    }
  }
  return true
}
