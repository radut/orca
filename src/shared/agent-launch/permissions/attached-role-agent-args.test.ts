import { describe, expect, it } from 'vitest'
import { tokenizeStartupCommand } from '../startup/tui-agent-startup-shell'
import { withAttachedRoleArgs } from './attached-role-agent-args'

function tokens(args: string | null): string[] {
  const parsed = tokenizeStartupCommand(args ?? '', 'posix')
  if (!parsed.ok) {
    throw new Error('unparsable')
  }
  return parsed.tokens
}

describe('withAttachedRoleArgs', () => {
  it('leaves a Codex reviewer nothing that loosens its read-only sandbox', () => {
    const args = withAttachedRoleArgs(
      `--dangerously-bypass-approvals-and-sandbox -m gpt-5 -c 'sandbox_mode="danger-full-access"' --config approval_policy=on-request -c model_reasoning_effort=high -p fast -s workspace-write --sandbox=danger-full-access -capproval_policy=never`,
      'codex',
      'reviewer',
      'posix'
    )
    expect(tokens(args)).toEqual([
      '-m',
      'gpt-5',
      '-c',
      'model_reasoning_effort=high',
      '--sandbox',
      'read-only',
      '--ask-for-approval',
      'never'
    ])
  })

  it("adds Claude's role deny rules to its own inline settings", () => {
    const args = withAttachedRoleArgs(
      `--model opus --settings '{"permissions":{"deny":["WebFetch"]},"env":{"A":"1"}}'`,
      'claude',
      'reviewer',
      'posix'
    )
    const t = tokens(args)
    expect(t.filter((token) => token === '--settings')).toHaveLength(1)
    const settings = JSON.parse(t[t.indexOf('--settings') + 1])
    expect(settings.env).toEqual({ A: '1' })
    expect(settings.permissions.deny).toEqual(
      expect.arrayContaining([
        'WebFetch',
        'Edit',
        'Write',
        'Bash(git commit:*)',
        'Bash(git push:*)'
      ])
    )
  })
})
