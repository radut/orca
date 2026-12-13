import { describe, expect, it } from 'vitest'
import { applyClaudeSettingsEdit, readClaudeSettingsView } from './claude-settings-document'

const ORIGINAL = `{
    "model": "opus",
    "permissions": {
        "allow": ["Bash(npm run lint)"],
        "defaultMode": "acceptEdits"
    },
    "hooks": {
        "PreToolUse": [
            { "matcher": "Bash", "hooks": [{ "type": "command", "command": "./check.sh", "timeout": 30 }] }
        ]
    },
    "env": { "ANTHROPIC_API_KEY": "sk-ant-example", "DEBUG": "1" }
}
`

describe('applyClaudeSettingsEdit', () => {
  it('changes only the edited rule and keeps every other key and the file indent', () => {
    const result = applyClaudeSettingsEdit(ORIGINAL, {
      kind: 'permission-add',
      list: 'deny',
      rule: 'Read(./.env)'
    })
    expect(result).toEqual({
      ok: true,
      text: `{
    "model": "opus",
    "permissions": {
        "allow": [
            "Bash(npm run lint)"
        ],
        "defaultMode": "acceptEdits",
        "deny": [
            "Read(./.env)"
        ]
    },
    "hooks": {
        "PreToolUse": [
            {
                "matcher": "Bash",
                "hooks": [
                    {
                        "type": "command",
                        "command": "./check.sh",
                        "timeout": 30
                    }
                ]
            }
        ]
    },
    "env": {
        "ANTHROPIC_API_KEY": "sk-ant-example",
        "DEBUG": "1"
    }
}
`
    })
  })

  it('keeps a hook timeout when its matcher changes, and refuses invalid rules', () => {
    const result = applyClaudeSettingsEdit(ORIGINAL, {
      kind: 'hook-replace',
      from: { event: 'PreToolUse', matcher: 'Bash', command: './check.sh' },
      to: { event: 'PreToolUse', matcher: 'Bash|Edit', command: './verify.sh' }
    })
    expect(result.ok && JSON.parse(result.text).hooks.PreToolUse).toEqual([
      { matcher: 'Bash|Edit', hooks: [{ type: 'command', command: './verify.sh', timeout: 30 }] }
    ])
    expect(
      applyClaudeSettingsEdit(ORIGINAL, { kind: 'permission-add', list: 'allow', rule: 'Bash(\n)' })
    ).toEqual({ ok: false, error: 'invalid-rule' })
  })
})

describe('readClaudeSettingsView', () => {
  it('masks every env value', () => {
    const view = readClaudeSettingsView(ORIGINAL)
    expect(view.otherKeys.find((entry) => entry.key === 'env')?.value).toBe(
      '{\n  "ANTHROPIC_API_KEY": "••••••",\n  "DEBUG": "••••••"\n}'
    )
    expect(view.permissions.allow).toEqual(['Bash(npm run lint)'])
  })
})
