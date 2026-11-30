import type { ModelRelayCredential } from './model-relay-credentials'

/** The agents whose model traffic the relay carries, each to its provider. */
export type ModelRelayAgent = 'claude' | 'codex'

export type ModelRelayRoute = {
  agent: ModelRelayAgent
  /** Path prefix on the relay, as a host's agent is configured with it. */
  prefix: string
  upstreamHost: string
  /** Path prefix on the provider the rest of the request path is appended to. */
  upstreamBase: string
}

/** Claude: `ANTHROPIC_BASE_URL=<relay>/anthropic`. Codex: model provider and `chatgpt_base_url`
 *  at `<relay>/chatgpt` (its ChatGPT login talks to chatgpt.com/backend-api). */
export const MODEL_RELAY_ROUTES: readonly ModelRelayRoute[] = [
  { agent: 'claude', prefix: '/anthropic', upstreamHost: 'api.anthropic.com', upstreamBase: '' },
  { agent: 'codex', prefix: '/chatgpt', upstreamHost: 'chatgpt.com', upstreamBase: '/backend-api' }
]

export function matchModelRelayRoute(path: string): ModelRelayRoute | null {
  return (
    MODEL_RELAY_ROUTES.find(
      (route) => path === route.prefix || path.startsWith(`${route.prefix}/`)
    ) ?? null
  )
}

export function upstreamPath(route: ModelRelayRoute, path: string): string {
  return route.upstreamBase + path.slice(route.prefix.length)
}

// Never forwarded: hop-by-hop headers, the host's own credentials, and its relay token.
const DROPPED_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'authorization',
  'x-api-key',
  'chatgpt-account-id',
  'cookie',
  // Responses are inspected for usage, so they come back unencoded.
  'accept-encoding'
])

const CLAUDE_OAUTH_BETA = 'oauth-2025-04-20'

/** The headers sent upstream: the host's request minus its own auth, plus this account's login. */
export function upstreamHeaders(
  route: ModelRelayRoute,
  incoming: Readonly<Record<string, string | string[] | undefined>>,
  credential: ModelRelayCredential
): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(incoming)) {
    const key = name.toLowerCase()
    if (value === undefined || DROPPED_HEADERS.has(key)) {
      continue
    }
    headers[key] = Array.isArray(value) ? value.join(', ') : value
  }
  headers.host = route.upstreamHost
  headers.authorization = `Bearer ${credential.accessToken}`
  if (route.agent === 'claude') {
    const betas = (headers['anthropic-beta'] ?? '')
      .split(',')
      .map((beta) => beta.trim())
      .filter(Boolean)
    headers['anthropic-beta'] = [...new Set([...betas, CLAUDE_OAUTH_BETA])].join(',')
  } else if (credential.providerAccountId) {
    headers['chatgpt-account-id'] = credential.providerAccountId
  }
  return headers
}
