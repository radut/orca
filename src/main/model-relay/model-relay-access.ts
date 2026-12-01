import type { IncomingMessage, ServerResponse } from 'node:http'
import { TLSSocket } from 'node:tls'
import {
  presentedRelayToken,
  type ModelRelayLaunch,
  type ModelRelayLaunchTokens
} from './model-relay-launch-tokens'

const HOST_SAN = /(?:^|,\s*)URI:orca-host:([A-Za-z0-9._:-]{1,256})(?:,|$)/

/** The paired host a client certificate names; null without one (plain HTTP, or none presented). */
export function certifiedHostId(req: IncomingMessage): string | null {
  if (!(req.socket instanceof TLSSocket) || !req.socket.authorized) {
    return null
  }
  const san = req.socket.getPeerCertificate().subjectaltname ?? ''
  return HOST_SAN.exec(san)?.[1] ?? null
}

export type RelayAccessDeps = {
  tokens: ModelRelayLaunchTokens
  /** Mutual TLS is on: the certificate, not the address, names the host. */
  tls?: unknown
  launchAllowed?: (launch: ModelRelayLaunch) => boolean
}

/** With mutual TLS the certificate names the host; on the tailnet without it, the first address
 *  the token was presented from stands in for it. */
function presentedFromItsHost(
  deps: RelayAccessDeps,
  req: IncomingMessage,
  token: string,
  launch: ModelRelayLaunch
): boolean {
  if (deps.tls) {
    const host = certifiedHostId(req)
    return host !== null && host === launch.environmentId
  }
  return deps.tokens.bindSource(token, (req.socket.remoteAddress ?? '').replace(/^::ffff:/, ''))
}

/** The launch a request may act for: a live token, presented from its own host, still allowed. */
export function authorizedLaunch(
  deps: RelayAccessDeps,
  req: IncomingMessage
): { token: string; launch: ModelRelayLaunch } | null {
  const token = presentedRelayToken(req.headers)
  const launch = deps.tokens.resolve(token)
  if (
    !launch ||
    !token ||
    deps.launchAllowed?.(launch) === false ||
    !presentedFromItsHost(deps, req, token, launch)
  ) {
    return null
  }
  return { token, launch }
}

export function refuse(res: ServerResponse, status: number, message: string): void {
  if (res.headersSent) {
    res.destroy()
    return
  }
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ type: 'error', error: { type: 'relay_error', message } }))
}

/** A coordinator that another copy replaced acts for no one: no relayed call, so no login refresh and no push. */
export function refusedWhileFenced(
  res: ServerResponse,
  fenced: (() => string | undefined) | undefined
): boolean {
  const reason = fenced?.()
  if (reason) {
    refuse(res, 503, reason)
  }
  return Boolean(reason)
}
