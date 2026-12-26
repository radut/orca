import { createHash, timingSafeEqual } from 'node:crypto'

// Program Resume Protocol (OSC 7577), revision 0.5: a program declares the argv that resumes it.

export const PROGRAM_RESUME_OSC_PREFIX = '\x1b]7577;'
/** Spec minimum, counting the OSC prefix and terminator; larger reports can't be verified. */
export const PROGRAM_RESUME_MAX_REPORT_BYTES = 2048
export const PROGRAM_RESUME_MAX_ARGV = 64
const TIME_WINDOW_SECONDS = 60
const IMPLEMENTED_KEYS = new Set(['pid', 'time', 'mac', 'argv', 'cwd', 'clear', 'need'])
const PAIR = /^([a-z]+)=([A-Za-z0-9_.,+/=-]*)$/
const DIGITS = /^[1-9][0-9]*$/
const MAC = /^[0-9a-f]{64}$/
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/
// oxlint-disable-next-line no-control-regex -- the spec forbids C0, DEL and C1 controls in decoded values.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/

export type ProgramResumeVerdict =
  | { kind: 'ignored' }
  /** Authenticated but refused: drops the owner's record. `pid` is null when unusable. */
  | { kind: 'rejected'; pid: number | null }
  | { kind: 'clear'; pid: number; time: number }
  | { kind: 'report'; pid: number; time: number; argv: string[]; cwd: string | null }

function decodeBase64Utf8(value: string): string | null {
  if (!BASE64.test(value)) {
    return null
  }
  const padded = value.includes('=')
  if ((padded && value.length % 4 !== 0) || (!padded && value.length % 4 === 1)) {
    return null
  }
  const bytes = Buffer.from(value, 'base64')
  // Non-canonical trailing bits mean a different encoder produced it: reject rather than guess.
  if (bytes.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')) {
    return null
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return CONTROL.test(text) ? null : text
  } catch {
    return null
  }
}

/** POSIX `/…`, a drive-letter path (`C:\` or `C:/`) or a UNC share. */
export function isProgramResumeAbsolutePath(value: string): boolean {
  return value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\/]+[\\/]/.test(value)
}

function parseCount(value: string | undefined): number | null {
  if (value === undefined || !DIGITS.test(value)) {
    return null
  }
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) ? parsed : null
}

function macMatches(signed: string, mac: string, token: string): boolean {
  const expected = createHash('sha256').update(`${signed}:${token}`, 'utf8').digest()
  return timingSafeEqual(expected, Buffer.from(mac, 'hex'))
}

/** Verifies one OSC 7577 body (between `7577;` and the terminator) against the pane's token. */
export function verifyProgramResumeBody(
  body: string,
  token: string,
  nowSeconds: number
): ProgramResumeVerdict {
  const macAt = body.lastIndexOf(':mac=')
  if (macAt === -1) {
    return { kind: 'ignored' }
  }
  const signed = body.slice(0, macAt)
  const mac = body.slice(macAt + ':mac='.length)
  if (!MAC.test(mac) || !macMatches(signed, mac, token)) {
    return { kind: 'ignored' }
  }
  const time = parseCount(/(?:^|:)time=([^:]*)/.exec(signed)?.[1])
  if (time === null || Math.abs(nowSeconds - time) > TIME_WINDOW_SECONDS) {
    return { kind: 'ignored' }
  }
  const fields = new Map<string, string>()
  let malformed = false
  for (const pair of signed.split(':')) {
    const match = PAIR.exec(pair)
    if (!match || fields.has(match[1]!)) {
      malformed = true
      continue
    }
    fields.set(match[1]!, match[2]!)
  }
  const pid = parseCount(fields.get('pid'))
  const reject = { kind: 'rejected', pid } as const
  if (malformed || pid === null || fields.get('time') === undefined) {
    return reject
  }
  const need = fields.get('need')
  if (need !== undefined && need.split(',').some((key) => !IMPLEMENTED_KEYS.has(key))) {
    return reject
  }
  const argvField = fields.get('argv')
  const clear = fields.get('clear')
  if ((argvField === undefined) === (clear === undefined)) {
    return reject
  }
  if (clear !== undefined) {
    return clear === '1' ? { kind: 'clear', pid, time } : reject
  }
  const encoded = argvField!.split(',')
  if (encoded.length > PROGRAM_RESUME_MAX_ARGV) {
    return reject
  }
  const argv: string[] = []
  for (const element of encoded) {
    const decoded = decodeBase64Utf8(element)
    if (decoded === null) {
      return reject
    }
    argv.push(decoded)
  }
  const program = argv[0]!
  // A bare name is looked up on PATH; anything with a separator must be absolute.
  const bareName = !program.startsWith('-') && !/[\\/]/.test(program)
  if (!program || !(bareName || isProgramResumeAbsolutePath(program))) {
    return reject
  }
  const cwdField = fields.get('cwd')
  const cwd = cwdField === undefined ? null : decodeBase64Utf8(cwdField)
  if (cwdField !== undefined && (cwd === null || !isProgramResumeAbsolutePath(cwd))) {
    return reject
  }
  return { kind: 'report', pid, time, argv, cwd }
}
