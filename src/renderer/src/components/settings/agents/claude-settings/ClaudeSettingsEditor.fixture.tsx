import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { readClaudeSettingsView } from '../../../../../../shared/claude-settings/claude-settings-document'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { ClaudeSettingsEditor, ClaudeSettingsOtherKeys } from './ClaudeSettingsEditor'
import type { ClaudeSettingsScopeStates } from './use-claude-settings-scopes'

const USER = JSON.stringify({
  model: 'opus',
  permissions: {
    allow: ['Bash(npm run test:*)', 'WebFetch(domain:docs.example.com)'],
    deny: ['Read(~/.ssh/**)'],
    defaultMode: 'acceptEdits'
  },
  hooks: {
    Stop: [{ hooks: [{ type: 'command', command: 'notify-send "Claude finished"' }] }]
  },
  env: { EXAMPLE_API_TOKEN: 'sk-example-not-real-0000', LOG_LEVEL: 'debug' }
})

const PROJECT = JSON.stringify({
  permissions: { ask: ['Bash(git push:*)'], deny: ['Read(./.env)'] },
  hooks: {
    PostToolUse: [
      { matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'pnpm exec oxfmt --write' }] }
    ]
  }
})

const LOCAL = JSON.stringify({ permissions: { allow: ['mcp__example__search'] } })

const scopes: ClaudeSettingsScopeStates = {
  user: {
    status: 'ready',
    path: '/home/dev/.claude/settings.json',
    view: readClaudeSettingsView(USER)
  },
  project: {
    status: 'ready',
    path: '/work/acme-web/.claude/settings.json',
    view: readClaudeSettingsView(PROJECT)
  },
  local: {
    status: 'ready',
    path: '/work/acme-web/.claude/settings.local.json',
    view: readClaudeSettingsView(LOCAL)
  }
}

export const allScopes = defineFixture({
  width: 820,
  render: () => (
    <div className="settings-view-shell bg-background p-6">
      <SettingsGroup
        title="Claude Code settings files"
        description="Permission rules and hooks from Claude's settings.json on this host. Not available in the phone app."
      >
        <ClaudeSettingsEditor
          scopes={scopes}
          onEdit={async () => ({ ok: false, error: 'changed' })}
          projectPicker={
            <div className="flex items-center gap-2 pb-1 text-xs">
              <span className="w-14 shrink-0 font-medium">Project</span>
              <span>acme-web</span>
            </div>
          }
        />
      </SettingsGroup>
    </div>
  )
})

export const missingAndInvalid = defineFixture({
  width: 820,
  render: () => (
    <div className="settings-view-shell bg-background p-6">
      <ClaudeSettingsEditor
        scopes={{
          user: {
            status: 'ready',
            path: '/home/dev/.claude/settings.json',
            view: readClaudeSettingsView(null)
          },
          project: {
            status: 'ready',
            path: '/work/acme-web/.claude/settings.json',
            view: readClaudeSettingsView('{ "permissions": ')
          },
          local: { status: 'no-project' }
        }}
        onEdit={async () => ({ ok: false, error: 'changed' })}
        projectPicker={null}
      />
    </div>
  )
})

/** The read-only keys below the editor, with env values masked. */
export const otherSettings = defineFixture({
  width: 820,
  render: () => (
    <div className="settings-view-shell bg-background p-6">
      <ClaudeSettingsOtherKeys scopes={scopes} />
    </div>
  )
})
