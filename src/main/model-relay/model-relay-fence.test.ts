import { afterEach, describe, expect, it } from 'vitest'
import { ModelRelayAccounting } from './model-relay-accounting'
import { ModelRelayLaunchTokens } from './model-relay-launch-tokens'
import { startModelRelayServer, type ModelRelayServer } from './model-relay-server'

describe('model relay while the coordinator is fenced', () => {
  let server: ModelRelayServer | undefined

  afterEach(async () => {
    await server?.close()
  })

  it('relays nothing, refreshes no login and forwards no push, with the reason; inert when not fenced', async () => {
    let fenceReason: string | undefined = 'Another copy of this coordinator leads term 9.'
    let accountLookups = 0
    const tokens = new ModelRelayLaunchTokens()
    const token = tokens.issue({
      agent: 'claude',
      accountId: 'acct',
      environmentId: null,
      dispatchId: null,
      grantId: null,
      peerFingerprint: null,
      mayUseAccounts: 'any'
    })
    server = await startModelRelayServer(
      { host: '127.0.0.1', port: 0 },
      {
        tokens,
        accounting: new ModelRelayAccounting(),
        accountHome: () => {
          accountLookups += 1
          return null
        },
        ownsRefresh: true,
        gitMirrorRoot: '/nonexistent',
        fenced: () => fenceReason
      }
    )
    const call = (path: string, method = 'POST') =>
      fetch(`${server!.url}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: method === 'POST' ? '{}' : undefined
      })

    for (const [path, method] of [
      ['/anthropic/v1/messages', 'POST'],
      ['/git/github.com/o/r.git/git-receive-pack', 'POST'],
      ['/npm/react', 'GET']
    ] as const) {
      const fenced = await call(path, method)
      expect(fenced.status).toBe(503)
      expect(await fenced.text()).toContain('Another copy of this coordinator leads term 9.')
    }
    // No account was looked up, so no login could be read or refreshed.
    expect(accountLookups).toBe(0)

    fenceReason = undefined
    const open = await call('/anthropic/v1/messages')
    expect(open.status).toBe(503)
    expect(await open.text()).toContain('no longer has this account')
    expect(accountLookups).toBe(1)
  })
})
