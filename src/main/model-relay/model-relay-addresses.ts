import { isIPv4 } from 'node:net'

/**
 * Which relay addresses a host is given, by the subnet its address is in:
 * `ORCA_MODEL_RELAY_ROUTES=<cidr>=<url>[,<url>…];…;*=<url>[,<url>…]`. Hosts on the cluster nodes'
 * own subnet reach the relay only on the nodes' addresses (the load balancer's is asymmetric from
 * there); everyone else uses the load balancer's. First match wins; `*` is everyone else.
 */
export const MODEL_RELAY_ROUTES_ENV = 'ORCA_MODEL_RELAY_ROUTES'

type RelayRoute = { network: number; mask: number; urls: string[] } | { any: true; urls: string[] }

function ipv4Number(address: string): number {
  return address.split('.').reduce((value, part) => value * 256 + Number(part), 0)
}

function parseUrls(text: string): string[] | null {
  const urls = text.split(',').map((url) => url.trim())
  return urls.length > 0 && urls.every((url) => /^https:\/\/[^\s/]+$/.test(url)) ? urls : null
}

/** The routes in order; null when any entry is malformed (no routing on a half-read setting). */
export function parseRelayRoutes(text: string | undefined): RelayRoute[] | null {
  if (!text?.trim()) {
    return null
  }
  const routes: RelayRoute[] = []
  for (const entry of text
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)) {
    const split = entry.indexOf('=')
    const target = split > 0 ? entry.slice(0, split).trim() : ''
    const urls = parseUrls(entry.slice(split + 1))
    if (!urls) {
      return null
    }
    if (target === '*') {
      routes.push({ any: true, urls })
      continue
    }
    const [network, bits] = target.split('/')
    const prefix = Number(bits)
    if (!isIPv4(network) || !Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      return null
    }
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
    routes.push({ network: (ipv4Number(network) & mask) >>> 0, mask, urls })
  }
  return routes
}

/** The relay addresses for a host at `hostAddress`, in the order its forwarder tries them; empty
 *  when no route matches (the caller keeps its single address). */
export function relayUrlsForHost(routes: readonly RelayRoute[], hostAddress: string): string[] {
  const address = hostAddress.replace(/^::ffff:/, '')
  for (const route of routes) {
    if ('any' in route) {
      return route.urls
    }
    if (isIPv4(address) && (ipv4Number(address) & route.mask) >>> 0 === route.network) {
      return route.urls
    }
  }
  return []
}
