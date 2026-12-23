import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifyProgramResumeBody } from './program-resume-protocol'

// Test vectors from the Program Resume Protocol revision 0.5 spec.
const TOKEN = 'dummy-token-replace-me'
const NOW = 1795543200
const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64')
const signed = (body: string): string =>
  `${body}:mac=${createHash('sha256').update(`${body}:${TOKEN}`).digest('hex')}`

describe('verifyProgramResumeBody', () => {
  it('accepts the spec vectors', () => {
    expect(
      verifyProgramResumeBody(
        'pid=74877:time=1795543200:argv=bnZpbQ==,LVM=,L2hvbWUvdXNlci8ubG9jYWwvc3RhdGUvbnZpbS9zZXNzaW9ucy84ZjJjMWQudmlt:mac=9dbb99bfb856749a87563839d7ce9062818d78cf25909db93f309e0cd3b1909b',
        TOKEN,
        NOW
      )
    ).toEqual({
      kind: 'report',
      pid: 74877,
      time: NOW,
      argv: ['nvim', '-S', '/home/user/.local/state/nvim/sessions/8f2c1d.vim'],
      cwd: null
    })
    expect(
      verifyProgramResumeBody(
        'pid=74877:time=1795543200:argv=bGF6eWdpdA==:cwd=L2hvbWUvdXNlci9zcmMvcHJvamVjdA==:mac=35cb909805c380336efd3689a125acc774a9dec8422a1d21492ebec06ca758e1',
        TOKEN,
        NOW
      )
    ).toMatchObject({ kind: 'report', argv: ['lazygit'], cwd: '/home/user/src/project' })
    expect(
      verifyProgramResumeBody(
        'pid=74877:time=1795543200:clear=1:mac=c30603369f98fef581a4098be889175b0c74f0641e49f8b25f4326cb38f97c93',
        TOKEN,
        NOW
      )
    ).toEqual({ kind: 'clear', pid: 74877, time: NOW })
  })

  it('ignores reports it cannot authenticate or that fall outside the time window', () => {
    const body = `pid=1:time=${NOW}:argv=${b64('vim')}`
    expect(verifyProgramResumeBody(signed(body), 'another-token-entirely', NOW).kind).toBe(
      'ignored'
    )
    expect(verifyProgramResumeBody(`${body}:mac=${'0'.repeat(64)}`, TOKEN, NOW).kind).toBe(
      'ignored'
    )
    expect(verifyProgramResumeBody(signed(body), TOKEN, NOW + 61).kind).toBe('ignored')
    expect(verifyProgramResumeBody(signed(`pid=1:argv=${b64('vim')}`), TOKEN, NOW).kind).toBe(
      'ignored'
    )
  })

  it('rejects authenticated reports a resume must not run', () => {
    const cases = [
      `pid=1:time=${NOW}:argv=${b64('./run.sh')}`,
      `pid=1:time=${NOW}:argv=${b64('-rf')}`,
      `pid=1:time=${NOW}:argv=`,
      `pid=1:time=${NOW}:argv=${b64('vim')}:clear=1`,
      `pid=1:time=${NOW}:argv=${b64('vim')}:cwd=${b64('project')}`,
      `pid=1:time=${NOW}:argv=${b64('vim')},${b64('a\nb')}`,
      `pid=1:time=${NOW}:argv=${b64('vim')}:need=future`,
      `pid=1:pid=2:time=${NOW}:argv=${b64('vim')}`,
      `pid=1:time=${NOW}:argv=${Array(65).fill(b64('x')).join(',')}`
    ]
    for (const body of cases) {
      expect(verifyProgramResumeBody(signed(body), TOKEN, NOW)).toEqual({
        kind: 'rejected',
        pid: 1
      })
    }
  })
})
