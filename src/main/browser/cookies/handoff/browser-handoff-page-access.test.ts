import { describe, expect, it } from 'vitest'
import { assertBrowserRpcHandoffAccess, registerHandoffPage } from './browser-handoff-page-access'

describe('Load here page access', () => {
  it('lets only the phone that opened the page reach it', () => {
    registerHandoffPage('handoff-page', { kind: 'paired-device', deviceId: 'phone-a' })
    const call = (caller: Parameters<typeof assertBrowserRpcHandoffAccess>[2]) => () =>
      assertBrowserRpcHandoffAccess('browser.cookie.get', { page: 'handoff-page' }, caller)
    expect(call({ kind: 'paired-device', deviceId: 'phone-a' })).not.toThrow()
    expect(call({ kind: 'local-cli' })).toThrow(/was not found/)
    expect(call({ kind: 'paired-device', deviceId: 'phone-a', agent: true })).toThrow()
    expect(call({ kind: 'paired-device', deviceId: 'desktop-b' })).toThrow()
    expect(call({ kind: 'desktop' })).toThrow()
    expect(() =>
      assertBrowserRpcHandoffAccess(
        'browser.cookie.get',
        { page: 'other-page' },
        { kind: 'local-cli' }
      )
    ).not.toThrow()
  })
})
