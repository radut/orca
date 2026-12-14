import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createServer as createTlsServer, request as httpsRequest } from 'node:https'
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
import { authorizedLaunch, certifiedHostId, refuse } from './model-relay-access'
import { parseGitCall, relayGit } from './model-relay-git'
import { relayNpm } from './model-relay-npm'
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
  /** What a host's own Orca may fetch on its client certificate alone: the repositories of the
   *  work placed on it; empty refuses. Only consulted with mutual TLS. */
  hostGitReadScope?: (environmentId: string) => Promise<readonly string[]>
  /** Where the coordinator keeps the bare copies workers' pushes are checked in. */
  gitMirrorRoot: string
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
  const access = authorizedLaunch(deps, req)
  if (!access || access.launch.agent !== route.agent) {
    refuse(res, 401, 'This launch has no relay grant here.')
    return
  }
  const { token, launch } = access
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

/**
 * A host's own Orca fetching for the work placed on it (no launch token yet): only with mutual TLS,
 * only git fetches, and only the repositories of that work, as a launch that can push nothing.
 */
async function hostRuntimeRead(
  deps: ModelRelayServerDeps,
  req: IncomingMessage
): Promise<{ launch: ModelRelayLaunch } | null> {
  const environmentId = deps.tls ? certifiedHostId(req) : null
  const path = req.url ?? ''
  if (
    !environmentId ||
    !deps.hostGitReadScope ||
    presentedRelayToken(req.headers) ||
    !path.startsWith('/git/') ||
    parseGitCall(req.method ?? 'GET', path)?.service !== 'git-upload-pack'
  ) {
    return null
  }
  const read = await deps.hostGitReadScope(environmentId)
  if (read.length === 0) {
    return null
  }
  return {
    launch: {
      agent: 'job',
      accountId: null,
      environmentId,
      dispatchId: null,
      taskId: null,
      grantId: null,
      peerFingerprint: null,
      branch: null,
      git: { read, push: null, protectedBranches: [] },
      source: null,
      mayUseAccounts: [],
      issuedAt: Date.now()
    }
  }
}

/** Git and the package registry for the same launches, on the same token and host check. */
async function relayAny(
  deps: ModelRelayServerDeps,
  req: IncomingMessage,
  res: ServerResponse,
  ownUrl: string
): Promise<void> {
  const path = req.url ?? ''
  if (!path.startsWith('/git/') && !path.startsWith('/npm/')) {
    await relay(deps, req, res)
    return
  }
  const access = authorizedLaunch(deps, req) ?? (await hostRuntimeRead(deps, req))
  if (!access) {
    refuse(res, 401, 'This launch has no relay grant here.')
    return
  }
  deps.log?.(`${req.method ?? '?'} ${path.split('?')[0]}`)
  if (path.startsWith('/npm/')) {
    relayNpm(req, res, ownUrl)
    return
  }
  await relayGit(access.launch, req, res, deps.gitMirrorRoot, (grantId) =>
    deps.tokens.hasGrant(grantId)
  )
}

export type ModelRelayServer = { url: string; close: () => Promise<void> }

/** Serves the relay on `host:port`; SSE passes through unbuffered with no idle timeout. */
export function startModelRelayServer(
  listen: { host: string; port: number },
  deps: ModelRelayServerDeps
): Promise<ModelRelayServer> {
  let ownUrl = ''
  const handle = (req: IncomingMessage, res: ServerResponse): void => {
    relayAny(deps, req, res, ownUrl).catch(() => {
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
      ownUrl = `${deps.tls ? 'https' : 'http'}://${listen.host}:${port}`
      resolve({
        url: `${deps.tls ? 'https' : 'http'}://${listen.host}:${port}`,
        close: () => new Promise((done) => server.close(() => done()))
      })
    })
  })
}
