import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createServer as createTlsServer, request as httpsRequest } from 'node:https'
import { TLSSocket } from 'node:tls'
import { pipeline } from 'node:stream'
import {
  ModelRelayUsageTap,
  usageLimitResetAt,
  type ModelRelayAccounting
} from './model-relay-accounting'
import {
  freshModelRelayCredential,
  readModelRelayCredential,
  refreshModelRelayCredential,
  type ModelRelayAccountHome,
  type ModelRelayCredential
} from './model-relay-credentials'
import {
  presentedRelayToken,
  type ModelRelayLaunch,
  type ModelRelayLaunchTokens
} from './model-relay-launch-tokens'
import {
  downstreamHeaders,
  matchModelRelayRoute,
  upstreamHeaders,
  upstreamPath,
  type ModelRelayAgent,
  type ModelRelayRoute
} from './model-relay-routes'

const MAX_REQUEST_BYTES = 64 * 1024 * 1024

export type ModelRelayServerDeps = {
  tokens: ModelRelayLaunchTokens
  accounting: ModelRelayAccounting
  /** Where an account's login lives here; null when this coordinator has no such account. */
  accountHome: (agent: ModelRelayAgent, accountId: string | null) => ModelRelayAccountHome | null
  /** A usage limit on the launch's account: the account to move it to, or undefined to pass it on. */
  onUsageLimit?: (
    launch: ModelRelayLaunch,
    resetsAt: number | null
  ) => Promise<string | null | undefined>
  /** The relay is the only refresher of these logins (the coordinator's own agents use it too).
   *  Otherwise the coordinator's CLIs refresh them, and an expired login waits for that. */
  ownsRefresh: boolean
  /** The login expired and nothing here may refresh it: remote agents wait until something does. */
  onLoginWaiting?: (account: ModelRelayAccountHome) => void
  /** Whether the launch's host may still use this coordinator's accounts (trust can drop). */
  launchAllowed?: (launch: ModelRelayLaunch) => boolean
  /** Mutual TLS: only hosts with a client certificate from this CA connect, and a token is honoured
   *  only from the host its certificate names (URI SAN orca-host:<environmentId>). */
  tls?: { cert: Buffer; key: Buffer; clientCa: Buffer }
  /** One line per request: method, route, status; never a header or a body. */
  log?: (line: string) => void
}

type UpstreamAnswer = {
  status: number
  headers: IncomingMessage['headers']
  body: IncomingMessage
  /** Ends the provider request, e.g. when the agent went away mid-answer (it stops the billing). */
  abort: () => void
}

function sendUpstream(
  route: ModelRelayRoute,
  req: IncomingMessage,
  body: Buffer,
  credential: ModelRelayCredential
): Promise<UpstreamAnswer> {
  return new Promise((resolve, reject) => {
    const upstream = httpsRequest(
      {
        host: route.upstreamHost,
        path: upstreamPath(route, req.url ?? '/'),
        method: req.method,
        headers: {
          ...upstreamHeaders(route, req.headers, credential),
          'content-length': `${body.length}`
        }
      },
      (answer) =>
        resolve({
          status: answer.statusCode ?? 502,
          headers: answer.headers,
          body: answer,
          abort: () => upstream.destroy()
        })
    )
    upstream.on('error', reject)
    upstream.end(body)
  })
}

function readBody(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_REQUEST_BYTES) {
        resolve(null)
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    // An agent that went away while sending gets nothing sent on its behalf.
    req.on('close', () => {
      if (!req.complete) {
        resolve(null)
      }
    })
    req.on('error', reject)
  })
}

const HOST_SAN = /(?:^|,\s*)URI:orca-host:([A-Za-z0-9._:-]{1,256})(?:,|$)/

/** The paired host a client certificate names; null without one (plain HTTP, or none presented). */
export function certifiedHostId(req: IncomingMessage): string | null {
  if (!(req.socket instanceof TLSSocket) || !req.socket.authorized) {
    return null
  }
  const san = req.socket.getPeerCertificate().subjectaltname ?? ''
  return HOST_SAN.exec(san)?.[1] ?? null
}

/** With mutual TLS the certificate names the host; on the tailnet without it, the first address
 *  the token was presented from stands in for it. */
function presentedFromItsHost(
  deps: ModelRelayServerDeps,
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

function refuse(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ type: 'error', error: { type: 'relay_error', message } }))
}

async function relay(
  deps: ModelRelayServerDeps,
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const route = matchModelRelayRoute(req.method ?? 'GET', req.url ?? '')
  if (!route) {
    refuse(res, 403, 'The relay does not carry this call.')
    return
  }
  const token = presentedRelayToken(req.headers)
  const launch = deps.tokens.resolve(token)
  if (
    !launch ||
    !token ||
    launch.agent !== route.agent ||
    deps.launchAllowed?.(launch) === false ||
    !presentedFromItsHost(deps, req, token, launch)
  ) {
    refuse(res, 401, 'This launch has no relay grant here.')
    return
  }
  const body = await readBody(req)
  if (!body) {
    refuse(res, 413, 'The request is too large for the relay.')
    return
  }
  let accountId = launch.accountId
  let refreshed = false
  let switched = false
  for (;;) {
    const home = deps.accountHome(route.agent, accountId)
    if (!home) {
      refuse(res, 503, 'The coordinator no longer has this account.')
      return
    }
    const credential = deps.ownsRefresh
      ? await freshModelRelayCredential(home)
      : await readModelRelayCredential(home)
    if (!deps.ownsRefresh && credential.expiresAt !== null && credential.expiresAt <= Date.now()) {
      // The coordinator's own CLI refreshes it; the agent holds and retries meanwhile.
      deps.onLoginWaiting?.(home)
      refuse(res, 503, "The coordinator's login is being renewed; try again shortly.")
      return
    }
    const answer = await sendUpstream(route, req, body, credential)
    const where = `${req.method} ${route.upstreamHost}${upstreamPath(route, (req.url ?? '').split('?')[0])}`
    if (answer.status === 401 && !refreshed && deps.ownsRefresh) {
      answer.body.resume()
      refreshed = true
      await refreshModelRelayCredential(home, credential.accessToken)
      deps.log?.(`${where} -> 401, refreshed`)
      continue
    }
    if (answer.status === 429 && !switched && deps.onUsageLimit) {
      const resetsAt = usageLimitResetAt(answer.headers)
      deps.accounting.record(
        { ...launch, accountId },
        {
          counts: { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 },
          limitedUntil: resetsAt
        }
      )
      const next = await deps.onUsageLimit({ ...launch, accountId }, resetsAt)
      if (next !== undefined && next !== accountId) {
        answer.body.resume()
        deps.tokens.rebind(token, next)
        accountId = next
        switched = true
        refreshed = false
        deps.log?.(`${where} -> 429, moved to another account`)
        continue
      }
    }
    deps.log?.(`${where} -> ${answer.status}`)
    const streaming = String(answer.headers['content-type'] ?? '').includes('event-stream')
    const tap = new ModelRelayUsageTap(streaming)
    res.writeHead(answer.status, downstreamHeaders(answer.headers))
    answer.body.on('data', (chunk: Buffer) => tap.push(chunk))
    // The agent went away (an interrupt): the provider request ends too, instead of streaming on.
    res.on('close', () => {
      if (!res.writableFinished) {
        answer.abort()
      }
    })
    pipeline(answer.body, res, (error) => {
      deps.accounting.record({ ...launch, accountId }, { counts: tap.finish() })
      if (error) {
        deps.log?.(`${where} -> stream ended early`)
      }
    })
    return
  }
}

export type ModelRelayServer = { url: string; close: () => Promise<void> }

/** Serves the relay on `host:port`; SSE passes through unbuffered with no idle timeout. */
export function startModelRelayServer(
  listen: { host: string; port: number },
  deps: ModelRelayServerDeps
): Promise<ModelRelayServer> {
  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    relay(deps, req, res).catch(() => {
      // The cause may carry provider text: only that the relay failed is told.
      deps.log?.(`${req.method ?? '?'} ${(req.url ?? '').split('?')[0]} -> relay failure`)
      if (!res.headersSent) {
        refuse(res, 502, 'The relay could not reach the provider.')
      } else {
        res.destroy()
      }
    })
  }
  const server: Server = deps.tls
    ? createTlsServer(
        {
          cert: deps.tls.cert,
          key: deps.tls.key,
          ca: deps.tls.clientCa,
          requestCert: true,
          rejectUnauthorized: true,
          minVersion: 'TLSv1.3'
        },
        handle
      )
    : createServer(handle)
  // No route upgrades: a client asking for a WebSocket hears it at once and falls back to HTTP.
  server.on('upgrade', (_req, socket) => {
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
  server.requestTimeout = 0
  server.keepAliveTimeout = 120_000
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(listen.port, listen.host, () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : listen.port
      resolve({
        url: `${deps.tls ? 'https' : 'http'}://${listen.host}:${port}`,
        close: () => new Promise((done) => server.close(() => done()))
      })
    })
  })
}
