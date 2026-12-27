import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { getDiskBaselineSignature } from '../../../shared/file-write/disk-baseline-signature'
import { missingOrIdenticalPrecondition } from '../../../shared/file-write/file-write-disk-precondition'
import { readLocalFileContent } from './filesystem-file-content-inspection'
import { writeLocalTextFileWithDiskPrecondition } from './local-disk-write-precondition'

let directory: string
let path: string

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'orca-utf16-save-'))
  path = join(directory, 'requirement.txt')
})

afterEach(() => rm(directory, { recursive: true, force: true }))

const utf16le = (text: string): Buffer => Buffer.from(`\uFEFF${text}`, 'utf16le')
const utf16be = (text: string): Buffer => utf16le(text).swap16()

it.each([
  ['UTF-16LE', utf16le, 'flask==3.1.0\r\n中文🧪\n'],
  ['UTF-16BE', utf16be, 'flask==3.1.0\r\n中文🧪\n'],
  ['UTF-16LE past the binary probe', utf16le, 'flask==3.1.0\r\n'.repeat(1024)],
  ['a BOM alone', utf16le, ''],
  ['one character', utf16be, 'a']
])('edits %s in its own encoding and converts it only on consent', async (_name, encode, text) => {
  const stored = encode(text)
  await writeFile(path, stored)
  expect(await readLocalFileContent(path, { decodeUtf16Bom: true })).toEqual({
    content: text,
    isBinary: false,
    diskSignature: getDiskBaselineSignature(text)
  })
  const baseline = { expectedSignature: getDiskBaselineSignature(text), decodeUtf16Bom: true }

  const lossless = { ...baseline, requireLosslessUtf8: true }
  expect(await writeLocalTextFileWithDiskPrecondition(path, text, lossless)).toEqual({
    ok: true,
    unchanged: true
  })
  expect(await writeLocalTextFileWithDiskPrecondition(path, 'edited 中\n', lossless)).toEqual({
    ok: true
  })
  expect(await readFile(path, 'hex')).toBe(encode('edited 中\n').toString('hex'))
  await writeFile(path, stored)

  const changed = encode(`${text}!`)
  await writeFile(path, changed)
  expect(await writeLocalTextFileWithDiskPrecondition(path, 'edited\n', baseline)).toEqual({
    ok: false,
    diskConflict: 'changed'
  })
  expect(await readFile(path, 'hex')).toBe(changed.toString('hex'))

  await writeFile(path, stored)
  expect(await writeLocalTextFileWithDiskPrecondition(path, 'edited\n', baseline)).toEqual({
    ok: true
  })
  expect(await readFile(path, 'utf8')).toBe('edited\n')
})

it.each(['', 'hello'])('never recreates %j over a UTF-16 file with that text', async (text) => {
  const stored = utf16le(text)
  await writeFile(path, stored)
  expect(
    await writeLocalTextFileWithDiskPrecondition(path, text, missingOrIdenticalPrecondition(text))
  ).toEqual({ ok: false, diskConflict: 'changed' })
  expect(await readFile(path, 'hex')).toBe(stored.toString('hex'))
})

it.each([
  [
    'Windows-1252',
    Buffer.from(
      'Gr\xfc\xdfe aus M\xfcnchen, \x84Musik\x93 f\xfcr 5 \x80 \x96 \xfcberall.\n',
      'latin1'
    ),
    'Grüße aus München, „Musik“ für 5 € – überall.\n'
  ],
  [
    'Latin-1',
    Buffer.from(
      'Le caf\xe9 est tr\xe8s bon, \xe0 la fran\xe7aise. Na\xefve \xe9t\xe9.\n',
      'latin1'
    ),
    'Le café est très bon, à la française. Naïve été.\n'
  ]
])(
  'saves %s text back in its encoding, refusing what it cannot hold',
  async (_name, stored, text) => {
    await writeFile(path, stored)
    const { content } = await readLocalFileContent(path, { decodeUtf16Bom: true })
    expect(content).toBe(text)
    const baseline = {
      expectedSignature: getDiskBaselineSignature(content),
      decodeUtf16Bom: true,
      requireLosslessUtf8: true
    }

    expect(await writeLocalTextFileWithDiskPrecondition(path, `${content}ü`, baseline)).toEqual({
      ok: true
    })
    expect(await readFile(path, 'hex')).toBe(
      Buffer.concat([stored, Buffer.from([0xfc])]).toString('hex')
    )
    await writeFile(path, stored)
    expect(await writeLocalTextFileWithDiskPrecondition(path, `${content}中`, baseline)).toEqual({
      ok: false,
      diskConflict: 'not-utf8'
    })
    expect(await readFile(path, 'hex')).toBe(stored.toString('hex'))
  }
)
