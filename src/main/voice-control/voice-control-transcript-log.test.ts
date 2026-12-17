import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  VoiceControlTranscriptLog,
  readVoiceTranscriptLog,
  voiceControlTranscriptLogPath
} from './voice-control-transcript-log'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'voice-transcript-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('VoiceControlTranscriptLog', () => {
  it('appends entries and reads them back in order', async () => {
    const log = new VoiceControlTranscriptLog(voiceControlTranscriptLogPath(dir))
    await log.append({ ts: 1, kind: 'user', text: 'clone the repo' })
    await log.append({ ts: 2, kind: 'assistant', text: 'on it' })
    await log.append({
      ts: 3,
      kind: 'command',
      command: 'git status',
      cwd: '/tmp/x',
      output: 'clean'
    })
    await log.append({ ts: 4, kind: 'update', spokenName: 'oak', text: 'done' })
    await log.append({ ts: 5, kind: 'ui', summary: 'Clicked "Assigned to me".' })
    expect(await log.read()).toEqual([
      { ts: 1, kind: 'user', text: 'clone the repo' },
      { ts: 2, kind: 'assistant', text: 'on it' },
      { ts: 3, kind: 'command', command: 'git status', cwd: '/tmp/x', output: 'clean' },
      { ts: 4, kind: 'update', spokenName: 'oak', text: 'done' },
      { ts: 5, kind: 'ui', summary: 'Clicked "Assigned to me".' }
    ])
  })

  it('reads an empty list when the file does not exist', async () => {
    expect(await readVoiceTranscriptLog(join(dir, 'nope', 'transcript.jsonl'))).toEqual([])
  })

  it('skips a torn tail line and keeps the rest', async () => {
    const filePath = voiceControlTranscriptLogPath(dir)
    const log = new VoiceControlTranscriptLog(filePath)
    await log.append({ ts: 1, kind: 'user', text: 'hello' })
    // A crash mid-append leaves a partial line; the read must survive it.
    writeFileSync(filePath, `${readFileSync(filePath, 'utf8')}{"ts":2,"kind":"us`)
    expect(await log.read()).toEqual([{ ts: 1, kind: 'user', text: 'hello' }])
  })

  it('skips lines that fail the entry shape guard', async () => {
    const filePath = voiceControlTranscriptLogPath(dir)
    const log = new VoiceControlTranscriptLog(filePath)
    await log.append({ ts: 1, kind: 'user', text: 'kept' })
    writeFileSync(
      filePath,
      `${readFileSync(filePath, 'utf8')}${JSON.stringify({ ts: 2, kind: 'bogus' })}\n${JSON.stringify({ kind: 'user' })}\n`
    )
    expect(await log.read()).toEqual([{ ts: 1, kind: 'user', text: 'kept' }])
  })

  it('readback is bounded to the newest 200 entries', async () => {
    const log = new VoiceControlTranscriptLog(voiceControlTranscriptLogPath(dir))
    for (let i = 0; i < 210; i++) {
      await log.append({ ts: i, kind: 'user', text: `line ${i}` })
    }
    const read = await log.read()
    expect(read).toHaveLength(200)
    expect(read.at(-1)).toEqual({ ts: 209, kind: 'user', text: 'line 209' })
  })

  it('rotates to .1 when the file exceeds the size cap and keeps appending', async () => {
    const filePath = voiceControlTranscriptLogPath(dir)
    // Just over 1 MB of pre-existing log (e.g. left by the previous app run — the log
    // seeds its size on first append, so growth within a run is its own writes).
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, `${'x'.repeat(1024 * 1024 + 1)}\n`)
    const log = new VoiceControlTranscriptLog(filePath)
    await log.append({ ts: 1, kind: 'user', text: 'after rotation' })
    expect(await log.read()).toEqual([{ ts: 1, kind: 'user', text: 'after rotation' }])
    expect(statSync(`${filePath}.1`).size).toBeGreaterThan(1024 * 1024)
  })

  it('never rejects when the directory is not writable', async () => {
    const log = new VoiceControlTranscriptLog(join(dir, 'a-file-in-the-way', 'transcript.jsonl'))
    // Block mkdir by creating a file where the directory should be.
    writeFileSync(join(dir, 'a-file-in-the-way'), 'x')
    await expect(log.append({ ts: 1, kind: 'user', text: 'ignored' })).resolves.toBeUndefined()
    expect(await log.read()).toEqual([])
  })
})
