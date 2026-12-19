import { describe, expect, it } from 'vitest'
import {
  parseClaudePluginActionResult,
  parseClaudeMarketplaces,
  parseInstalledClaudePlugins
} from './claude-plugin-cli-output'

describe('claude plugin CLI output', () => {
  it('lists installed plugins without session-injected ones', () => {
    const stdout = JSON.stringify([
      { id: 'status-hooks@inline', version: '1.0.0', scope: 'session', enabled: true },
      { id: 'demo@demo-market', version: '1.0.0', scope: 'user', enabled: false },
      {
        id: 'cc-plugin-verbs@builtin',
        version: 'unknown',
        scope: 'user',
        enabled: true,
        displayName: 'Spinner verbs',
        summary: 'The words beside the spinner'
      }
    ])
    expect(parseInstalledClaudePlugins(stdout)).toEqual([
      {
        id: 'demo@demo-market',
        name: 'demo',
        marketplace: 'demo-market',
        version: '1.0.0',
        scope: 'user',
        enabled: false,
        description: null,
        builtin: false
      },
      {
        id: 'cc-plugin-verbs@builtin',
        name: 'Spinner verbs',
        marketplace: 'builtin',
        version: null,
        scope: 'user',
        enabled: true,
        description: 'The words beside the spinner',
        builtin: true
      }
    ])
  })

  it('names a marketplace by its repo, URL or folder', () => {
    const stdout = JSON.stringify([
      { name: 'a', source: 'github', repo: 'owner/repo' },
      { name: 'b', source: 'directory', path: '/srv/market' }
    ])
    expect(parseClaudeMarketplaces(stdout)).toEqual([
      { name: 'a', source: 'owner/repo' },
      { name: 'b', source: '/srv/market' }
    ])
  })

  it('reports a failed command with the message the CLI printed', () => {
    expect(
      parseClaudePluginActionResult({
        code: 1,
        timedOut: false,
        stdout:
          '{"command":"uninstall","outcome":"failed","message":"Plugin \\"x@y\\" not found in installed plugins"}\n',
        stderr: '✘ Failed to uninstall plugin "x@y"'
      })
    ).toEqual({ ok: false, message: 'Plugin "x@y" not found in installed plugins' })
    expect(
      parseClaudePluginActionResult({ code: 2, timedOut: false, stdout: '', stderr: '✘ boom\n' })
    ).toEqual({ ok: false, message: 'boom' })
  })
})
