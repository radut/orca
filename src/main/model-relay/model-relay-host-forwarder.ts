import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { pipeline } from 'node:stream'

/** What a worker host holds to reach its coordinator's relay: its own client certificate (made and
 *  kept on this host at join), the relay's CA, and the relay address it was given. */
export type RelayClientMaterial = {
  certPath: string
  keyPath: string
  caPath: string
  relayUrl: string
  /** More addresses of the same relay, tried in order when one cannot be reached (a host on the
   *  cluster nodes' own subnet gets each node's address). Tried from `relayUrl` on, then from the
   *  last one that answered. */
  relayUrls?: readonly string[]
  /** The name the relay's certificate carries, checked whatever address is dialled (one name in the
   *  certificate instead of every node address). */
  relayServerName?: string
}

type MaterialReader = () => Promise<RelayClientMaterial | null>

// Until placement's join installs its reader, a host has no client certificate and no forwarder.
let readMaterial: MaterialReader = async () => null

export function installRelayClientMaterial(reader: MaterialReader | null): void {
  readMaterial = reader ?? (async () => null)
}

// Hop-by-hop headers stay here; everything else (the launch token included) goes to the relay.
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host'
])

function forwardedHeaders(
  incoming: IncomingMessage['headers'],
  host: string
): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(incoming)) {
    if (value !== undefined && !HOP_BY_HOP.has(name.toLowerCase())) {
      headers[name] = Array.isArray(value) ? value.join(', ') : value
    }
  }
  headers.host = host
  return headers
}

type Tls = { cert: Buffer; key: Buffer; ca: Buffer; relays: URL[]; serverName?: string }

/** The relay's addresses, each once, in the order they are tried. */
function relayAddresses(material: RelayClientMaterial): string[] {
  return [...new Set([material.relayUrl, ...(material.relayUrls ?? [])])]
}

/** Read for every request, so a certificate renewed at join is used at once. */
async function loadTls(material: RelayClientMaterial): Promise<Tls> {
  const [cert, key, ca] = await Promise.all(
    [material.certPath, material.keyPath, material.caPath].map((path) => readFile(path))
  )
  return {
    cert,
    key,
    ca,
    relays: relayAddresses(material).map((url) => new URL(url)),
    ...(material.relayServerName ? { serverName: material.relayServerName } : {})
  }
}

function answerUnavailable(res: ServerResponse, type: string): void {
  // A retryable error: the agent holds and tries again, as with the coordinator down.
  if (!res.headersSent) {
    res.writeHead(503, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ type: 'error', error: { type } }))
  } else {
    res.destroy()
  }
}

/** The relay's answer without the hop-by-hop headers of the connection it came over. */
function answerHeaders(headers: IncomingMessage['headers']): IncomingMessage['headers'] {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !HOP_BY_HOP.has(name.toLowerCase()))
  )
}

// The address that answered last: the next request starts there.
let reachable = 0

/**
 * Sends one request to the relay, trying its addresses in turn: the body goes out only once a
 * connection stands, so an address that cannot be reached costs nothing and the next is tried.
 */
function forward(
  tls: Tls,
  req: IncomingMessage,
  res: ServerResponse,
  ownUrl: string,
  attempt = 0
): void {
  if (attempt >= tls.relays.length) {
    answerUnavailable(res, 'relay_unreachable')
    return
  }
  const index = (reachable + attempt) % tls.relays.length
  const relay = tls.relays[index]
  let connected = false
  const upstream = httpsRequest(
    {
      host: relay.hostname,
      port: relay.port || 443,
      path: req.url ?? '/',
      method: req.method,
      // The relay points package tarball links back at this address.
      headers: { ...forwardedHeaders(req.headers, relay.host), 'x-orca-relay-base': ownUrl },
      cert: tls.cert,
      key: tls.key,
      ca: tls.ca,
      ...(tls.serverName ? { servername: tls.serverName } : {}),
      minVersion: 'TLSv1.3'
    },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answerHeaders(answer.headers))
      pipeline(answer, res, () => {})
    }
  )
  const send = (): void => {
    connected = true
    reachable = index
    pipeline(req, upstream, () => {})
  }
  upstream.on('socket', (socket) => {
    if (socket.connecting) {
      socket.once('secureConnect', send)
    } else {
      send()
    }
  })
  upstream.on('error', () => {
    if (connected || res.headersSent) {
      answerUnavailable(res, 'relay_unreachable')
    } else {
      forward(tls, req, res, ownUrl, attempt + 1)
    }
  })
  // The agent went away: the request to the relay ends too.
  res.on('close', () => {
    if (!res.writableFinished) {
      upstream.destroy()
    }
  })
}

let running: { url: string; relays: string; server: Server } | null = null

/** A fixed loopback port, so the git and npm settings a host gets at join can name it. */
export const RELAY_FORWARDER_PORT_ENV = 'ORCA_RELAY_FORWARDER_PORT'
const DEFAULT_FORWARDER_PORT = 6791

function forwarderPort(): number {
  const port = Number(process.env[RELAY_FORWARDER_PORT_ENV] ?? DEFAULT_FORWARDER_PORT)
  return Number.isInteger(port) && port > 0 && port < 65_536 ? port : DEFAULT_FORWARDER_PORT
}
let starting: Promise<string | null> | null = null

/**
 * The loopback address this host's relayed agents use: a forwarder that adds the host's client
 * certificate on the way to the coordinator's relay (Codex cannot present one itself). Null when
 * this host has no client certificate, so the grant keeps the relay's own address.
 */
export function relayForwarderUrl(): Promise<string | null> {
  starting ??= startForwarder().finally(() => {
    starting = null
  })
  return starting
}

async function startForwarder(): Promise<string | null> {
  const material = await readMaterial()
  if (!material) {
    return null
  }
  const relays = relayAddresses(material).join(' ')
  if (running?.relays === relays) {
    return running.url
  }
  const server = createServer((req, res) => {
    loadTls(material).then(
      (tls) => forward(tls, req, res, running?.url ?? ''),
      () => answerUnavailable(res, 'relay_certificate_unreadable')
    )
  })
  server.requestTimeout = 0
  server.on('upgrade', (_req, socket) => {
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
  })
  const url = await new Promise<string>((resolve, reject) => {
    server.once('error', reject)
    // Loopback only: nothing else on the network can use this host's certificate through it.
    server.listen(forwarderPort(), '127.0.0.1', () => {
      const address = server.address()
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`)
    })
  })
  const previous = running
  running = { url, relays, server }
  previous?.server.close()
  return url
}
