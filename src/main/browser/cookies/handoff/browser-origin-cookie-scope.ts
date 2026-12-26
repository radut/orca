import { isValidCdpCookie, type CdpCookie, type CdpCookiePartitionKey } from '../browser-cdp-cookie'

/** A handoff never carries more than this many cookies; a real origin sends far fewer. */
export const ORIGIN_COOKIE_HANDOFF_MAX = 300

/** Only http(s) pages hand cookies over; null for anything else. */
export function originCookieHandoffUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') {
    return null
  }
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

/** The cookies a browser would send to `url`'s host (any path): never a sibling host's or another site's. */
export function cookiesSentToOrigin(cookies: readonly unknown[], url: URL): CdpCookie[] {
  const host = url.hostname.toLowerCase()
  const secureOrigin = url.protocol === 'https:'
  const sent: CdpCookie[] = []
  for (const cookie of cookies) {
    if (sent.length >= ORIGIN_COOKIE_HANDOFF_MAX) {
      break
    }
    if (!isValidCdpCookie(cookie) || cookie.partitionKeyOpaque === true) {
      continue
    }
    if ((cookie.secure === true && !secureOrigin) || !domainMatches(cookie.domain ?? '', host)) {
      continue
    }
    if (cookie.partitionKey && !partitionedForTopLevel(cookie.partitionKey, url, host)) {
      continue
    }
    sent.push(cookie)
  }
  return sent
}

// A partitioned row belongs to the page only when this site itself is the top level, not an embed elsewhere.
function partitionedForTopLevel(key: CdpCookiePartitionKey, url: URL, host: string): boolean {
  if (key.hasCrossSiteAncestor !== false) {
    return false
  }
  const site = originCookieHandoffUrl(key.topLevelSite)
  if (!site || site.protocol !== url.protocol) {
    return false
  }
  const siteHost = site.hostname.toLowerCase()
  return host === siteHost || domainMatches(`.${siteHost}`, host)
}

// RFC 6265 5.1.3; CDP spells host-only cookies without the leading dot.
function domainMatches(rawDomain: string, host: string): boolean {
  const domain = rawDomain.toLowerCase()
  if (!domain.startsWith('.')) {
    return domain === host
  }
  const bare = domain.slice(1)
  if (host === bare) {
    return true
  }
  // An IP address has no parent domains.
  const ipHost = host.includes(':') || /^[\d.]+$/.test(host)
  return bare.length > 0 && !ipHost && host.endsWith(domain)
}
