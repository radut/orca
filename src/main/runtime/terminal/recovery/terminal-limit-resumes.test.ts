import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TerminalLimitResume } from '../../../../shared/terminal/limit-resume/terminal-limit-resume'
import { TerminalLimitResumes, type TerminalLimitResumeFire } from './terminal-limit-resumes'

const NOW = Date.UTC(2026, 11, 8, 18, 0, 0)
const dirs: string[] = []

afterEach(() => {
  vi.useRealTimers()
  dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true }))
})

function stateFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'limit-resumes-'))
  dirs.push(dir)
  return join(dir, 'terminal-limit-resumes.json')
}

const entry = (paneKey: string, resumeAt: number): TerminalLimitResume => ({
  paneKey,
  provider: 'claude',
  stoppedAt: NOW - 1000,
  resumeAt,
  accountId: 'acc-b',
  accountLabel: 'ci-pool',
  onOwnAccount: false
})

function schedule(
  path: string,
  fire: (resume: TerminalLimitResume) => Promise<TerminalLimitResumeFire>
) {
  return new TerminalLimitResumes({
    filePath: () => path,
    now: Date.now,
    setTimer: (run, delay) => {
      const timer = setTimeout(run, delay)
      return { cancel: () => clearTimeout(timer) }
    },
    fire
  })
}

describe('TerminalLimitResumes', () => {
  it('resumes after a restart at its time, but not a stop a person cancelled', async () => {
    vi.useFakeTimers({ now: NOW })
    const path = stateFile()
    const before = schedule(path, async () => 'done')
    await before.restore()
    before.schedule(entry('acme-web:1', NOW + 60_000))
    before.schedule(entry('acme-web:2', NOW + 60_000))
    before.cancel('acme-web:2')
    await before.saved()
    before.dispose()

    const fired: string[] = []
    const after = schedule(path, async (resume) => {
      fired.push(resume.paneKey)
      return 'done'
    })
    await after.restore()
    await vi.advanceTimersByTimeAsync(59_999)
    expect(fired).toEqual([])
    await vi.advanceTimersByTimeAsync(1)
    expect(fired).toEqual(['acme-web:1'])
    expect(after.list().map((resume) => resume.paneKey)).toEqual(['acme-web:2'])

    await after.resumeNow('acme-web:2')
    expect(fired).toEqual(['acme-web:1', 'acme-web:2'])
    expect(after.list()).toEqual([])
  })

  it('tries again at the later reset a due resume names', async () => {
    vi.useFakeTimers({ now: NOW })
    const fired: number[] = []
    const resumes = schedule(stateFile(), async (resume) => {
      fired.push(resume.resumeAt)
      return fired.length === 1
        ? { retryAt: NOW + 120_000, accountId: 'acc-a', onOwnAccount: true }
        : 'done'
    })
    resumes.schedule(entry('acme-web:1', NOW + 60_000))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(resumes.get('acme-web:1')).toMatchObject({
      resumeAt: NOW + 120_000,
      accountId: 'acc-a',
      onOwnAccount: true
    })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fired).toEqual([NOW + 60_000, NOW + 120_000])
    expect(resumes.list()).toEqual([])
  })
})
