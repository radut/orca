import { describe, expect, it } from 'vitest'
import { cookiesSentToOrigin } from './browser-origin-cookie-scope'

const row = (name: string, domain: string, extra: Record<string, unknown> = {}) => ({
  name,
  value: 'v',
  domain,
  path: '/',
  session: true,
  ...extra
})

describe('cookiesSentToOrigin', () => {
  it('hands over only the cookies the origin itself would be sent', () => {
    const jar = [
      row('host', 'app.example.com'),
      row('parent', '.example.com'),
      row('sibling', 'auth.example.com'),
      row('siblingDomain', '.auth.example.com'),
      row('child', 'x.app.example.com'),
      row('other', '.example.org'),
      row('lookalike', '.ample.com'),
      row('suffix', 'evilapp.example.com'),
      row('opaque', '.example.com', { partitionKeyOpaque: true }),
      row('ownPartition', 'app.example.com', {
        partitionKey: { topLevelSite: 'https://example.com', hasCrossSiteAncestor: false }
      }),
      row('embeddedElsewhere', 'app.example.com', {
        partitionKey: { topLevelSite: 'https://example.org', hasCrossSiteAncestor: false }
      }),
      row('crossSiteFrame', 'app.example.com', {
        partitionKey: { topLevelSite: 'https://example.com', hasCrossSiteAncestor: true }
      }),
      row('httpPartition', 'app.example.com', {
        partitionKey: { topLevelSite: 'http://example.com', hasCrossSiteAncestor: false }
      }),
      { name: 'malformed', value: 'v', domain: 'app.example.com' }
    ]
    const names = (url: string) =>
      cookiesSentToOrigin(jar, new URL(url)).map((cookie) => cookie.name)
    expect(names('https://app.example.com/a')).toEqual(['host', 'parent', 'ownPartition'])
    expect(names('https://APP.example.com')).toEqual(['host', 'parent', 'ownPartition'])
    expect(
      cookiesSentToOrigin(
        [row('s', 'app.example.com', { secure: true })],
        new URL('http://app.example.com')
      )
    ).toEqual([])
    expect(
      cookiesSentToOrigin(
        [row('ip', '.0.0.1'), row('exact', '127.0.0.1')],
        new URL('http://127.0.0.1:3000')
      ).map((cookie) => cookie.name)
    ).toEqual(['exact'])
  })
})
