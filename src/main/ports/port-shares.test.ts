import { afterEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { holdSharedPortConnection, listPortShares, revokePortShare, sharePort } from './port-shares'
import { setPortShareHostKey } from '../runtime/environments/catalog/port-share-host-key'
import { parsePortShareLink } from '#shared/workspace/ports/port-share-link'

class FakeSocket extends EventEmitter {
  destroyed = false
  destroy(): this {
    this.destroyed = true
    this.emit('close')
    return this
  }
}

describe('port shares', () => {
  afterEach(() => {
    revokePortShare(5173)
    vi.useRealTimers()
  })

  it('admits a teammate only while the port is shared, and closes its connections when the share ends', () => {
    vi.useFakeTimers()
    setPortShareHostKey(() => 'host-public-key')
    expect(holdSharedPortConnection(5173, () => new FakeSocket())).toBeNull()

    const share = sharePort(5173)
    expect(parsePortShareLink(share.link)).toEqual({
      hostKeyFingerprint: expect.stringMatching(/^[0-9a-f]{32}$/),
      port: 5173
    })
    const revoked = holdSharedPortConnection(5173, () => new FakeSocket())
    expect(revoked).not.toBeNull()
    expect(revokePortShare(5173)).toBe(true)
    expect(revoked?.destroyed).toBe(true)
    expect(holdSharedPortConnection(5173, () => new FakeSocket())).toBeNull()

    sharePort(5173)
    const expired = holdSharedPortConnection(5173, () => new FakeSocket())
    vi.advanceTimersByTime(60 * 60 * 1000)
    expect(expired?.destroyed).toBe(true)
    expect(listPortShares()).toEqual([])
    expect(holdSharedPortConnection(5173, () => new FakeSocket())).toBeNull()
  })
})
