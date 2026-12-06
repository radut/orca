import type { RequestListener } from 'node:http'
import { BOOTSTRAP_PAIRING_PATH } from '../../../../../shared/remote-runtime/pairing/bootstrap-pairing-link'
import type { BootstrapPairingAnswer } from '../../server/pairing/bootstrap-pairing'

type Responder = (deviceId: string) => BootstrapPairingAnswer | null

let responder: Responder | null = null

/** Set by `orca serve` when it was started with a bootstrap pairing; null turns the path off. */
export function setBootstrapPairingResponder(next: Responder | null): void {
  responder = next
}

/** GET /pairing/bootstrap?d=<id>: the server key and its proof while that one-time pairing is unused;
 *  404 for anything else, so the path tells nothing to someone without the link. */
export function withBootstrapPairingEndpoint(next: RequestListener): RequestListener {
  return (request, response) => {
    const [path, query = ''] = (request.url ?? '').split('?', 2)
    if (path !== BOOTSTRAP_PAIRING_PATH || request.method !== 'GET') {
      next(request, response)
      return
    }
    const deviceId = new URLSearchParams(query).get('d') ?? ''
    const answer = responder && deviceId.length <= 64 ? responder(deviceId) : null
    response.setHeader('Cache-Control', 'no-store')
    if (!answer) {
      response.statusCode = 404
      response.setHeader('Content-Type', 'text/plain; charset=utf-8')
      response.end('not found\n')
      return
    }
    response.statusCode = 200
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(answer))
  }
}
