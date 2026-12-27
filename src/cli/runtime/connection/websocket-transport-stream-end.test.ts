import { expect, it, vi } from 'vitest'
import { subscribeWebSocket } from './websocket-transport'
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import type { RemoteRuntimeTransportSubscriptionCallbacks } from '../../../shared/remote-runtime/requests/remote-runtime-subscription-contract'

let hostCallbacks: RemoteRuntimeTransportSubscriptionCallbacks<unknown> | null = null
const close = vi.fn()
vi.mock('../../../shared/remote-runtime/requests/remote-runtime-subscription-transport', () => ({
  subscribeRemoteRuntimeTransport: async (
    _connection: unknown,
    _method: string,
    _params: unknown,
    _timeoutMs: number,
    callbacks: RemoteRuntimeTransportSubscriptionCallbacks<unknown>
  ) => {
    hostCallbacks = callbacks
    return { requestId: 'r', close, sendBinary: () => false }
  }
}))

it('closes a paired-host subscription when the host ends it, as the local socket does', async () => {
  const onClose = vi.fn()
  const onResponse = vi.fn()
  await subscribeWebSocket(
    pairedRuntimeConnectionFromOffer({
      endpoint: 'ws://127.0.0.1:1',
      deviceToken: 't',
      publicKeyB64: 'k'
    }),
    'agentSession.subscribe',
    {},
    1000,
    { onResponse, onError: vi.fn(), onClose }
  )
  hostCallbacks!.onResponse({
    id: 'r',
    ok: true,
    result: { type: 'end' },
    _meta: { runtimeId: 'x' }
  })
  expect(onResponse).toHaveBeenCalledTimes(1)
  expect(onClose).toHaveBeenCalledTimes(1)
  expect(close).toHaveBeenCalledTimes(1)
})
