import { afterEach, describe, expect, it } from 'vitest'
import {
  _resetKnownHostsCache,
  getGlabHostWebLocation,
  parseGlabAuthStatusHosts,
  rememberGlabHostWebLocations
} from './gitlab-known-host-probe'
import { parseGlabHostLogins } from './glab-auth-status-parsing'

describe('parseGlabAuthStatusHosts', () => {
  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n']
  ])('reads ported host headers from %s output', (_label, eol) => {
    const output = [
      'gitlab.com',
      '  ✓ Logged in to gitlab.com as alice (keyring)',
      'gitlab.internal:8443',
      '  x No token found',
      ''
    ].join(eol)

    expect(parseGlabAuthStatusHosts(output)).toEqual(['gitlab.com', 'gitlab.internal:8443'])
  })
})

describe('parseGlabHostLogins', () => {
  it('keeps a failing host beside working ones, from stderr-style colored output', () => {
    const check = '\u001b[0;32m\u2713\u001b[0m'
    const output = [
      'gitlab.com',
      `  ${check} Logged in to gitlab.com as alice (keyring)`,
      `  ${check} Token found: **************************`,
      '\u001b[1mgitlab.example.com:8443\u001b[0m',
      '  x gitlab.example.com:8443: API call failed: GET https://gitlab.example.com:8443/api/v4/user: 401 {message: 401 Unauthorized}',
      `  ${check} REST API Endpoint: https://gitlab.example.com:8443/api/v4/`,
      'git.example.com',
      '  ! No token found (checked config file, keyring, and environment variables).',
      'tools.example.com',
      `  ${check} Logged in to tools.example.com as bob (/home/bob/.config/glab-cli/config.yml)`,
      'ERROR: one or more hosts failed',
      ''
    ].join('\r\n')

    expect(parseGlabHostLogins(output)).toEqual([
      { host: 'gitlab.com', signedIn: true },
      { host: 'gitlab.example.com:8443', signedIn: false },
      { host: 'git.example.com', signedIn: false },
      { host: 'tools.example.com', signedIn: true }
    ])
  })

  it('reads a login line that has no host header above it', () => {
    expect(
      parseGlabHostLogins('\u2713 Logged in to gitlab.example.com as alice (GITLAB_TOKEN)\n')
    ).toEqual([{ host: 'gitlab.example.com', signedIn: true }])
  })
})

describe('glab host web locations', () => {
  afterEach(() => {
    _resetKnownHostsCache()
  })

  it('reads the Subfolder line from colored CRLF output', () => {
    const bold = (text: string): string => `\u001b[1m${text}\u001b[0m`
    const check = '\u001b[0;32m\u2713\u001b[0m'
    const output = [
      bold('Mounted.Example:8443'),
      `  ${check} Logged in to mounted.example:8443 as alice (keyring)`,
      `  ${check} Subfolder: ${bold('tools/gitlab')}`,
      bold('gitlab.com'),
      `  ${check} Logged in to gitlab.com as alice (keyring)`,
      `  ${check} REST API Endpoint: ${bold('https://gitlab.com/api/v4/')}`,
      ''
    ].join('\r\n')

    rememberGlabHostWebLocations(output)

    expect(getGlabHostWebLocation('mounted.example:8443')?.subfolder).toBe('tools/gitlab')
    expect(getGlabHostWebLocation('gitlab.com')?.subfolder).toBeUndefined()
  })

  it('does not credit an unrecognized host header to the host above it', () => {
    rememberGlabHostWebLocations(
      [
        'root.example',
        '  \u2713 Logged in to root.example as alice (keyring)',
        'my_gitlab.local',
        '  \u2713 Subfolder: gitlab',
        ''
      ].join('\n')
    )

    expect(getGlabHostWebLocation('root.example')?.subfolder).toBeUndefined()
  })

  it('reads the web origin from the endpoint unless api_host is another machine', () => {
    rememberGlabHostWebLocations(
      [
        'plain.example',
        '  \u2713 REST API Endpoint: http://plain.example:8080/tools/gitlab/api/v4/',
        'web.example',
        '  \u2713 REST API Endpoint: http://api.example/api/v4/',
        ''
      ].join('\n')
    )

    expect(getGlabHostWebLocation('plain.example')).toEqual({
      origin: 'http://plain.example:8080',
      subfolder: 'tools/gitlab'
    })
    expect(getGlabHostWebLocation('web.example')?.origin).toBeUndefined()
  })
})
