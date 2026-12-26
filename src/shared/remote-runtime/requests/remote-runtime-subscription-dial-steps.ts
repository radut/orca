import { errorMessage } from '../../errors/error-message'
import { RemoteRuntimeClientError } from '../remote-runtime-client-error'

/** Runs the caller's step between authentication and the subscribe request. Either outcome counts only while the
 *  dial is still live: the request is sent then, and a failed step fails the dial with the step's own error. */
export function runBeforeSubscribe(
  step: () => unknown,
  handlers: { live: () => boolean; send: () => void; fail: (error: unknown) => void }
): void {
  void Promise.resolve()
    .then(step)
    .then(
      () => handlers.live() && handlers.send(),
      (error: unknown) => handlers.live() && handlers.fail(error)
    )
}

/** Sends the subscription's hello. A legacy hello to a host latched to v2 throws; uncaught in a socket
 *  event it would quit the app, so it fails the dial instead. */
export function sendSubscriptionHello(
  socket: { send: (text: string) => void } | null,
  handshake: { helloText: () => string },
  fail: (error: RemoteRuntimeClientError) => void
): void {
  let hello: string
  try {
    hello = handshake.helloText()
  } catch (error) {
    fail(new RemoteRuntimeClientError('invalid_runtime_response', errorMessage(error)))
    return
  }
  socket?.send(hello)
}
