import type { Session } from 'electron'
import type { CdpCookie } from '../browser-cdp-cookie'
import { cookiesSentToOrigin, originCookieHandoffUrl } from './browser-origin-cookie-scope'
import { openCookieClearStore } from '../browser-cookie-clear-store'
import { mergeCdpCookiesIntoSession } from '../browser-partition-cookie-copy'
import { BrowserError } from '../../browser-error'
import { isEphemeralBrowserSession } from '../../sessions/profiles/browser-ephemeral-profiles'

/** Reads `session`'s cookies for `url`'s origin through CDP, which keeps partition keys. */
export async function readOriginCookiesForHandoff(
  targetSession: Session,
  url: URL
): Promise<CdpCookie[]> {
  const store = openCookieClearStore(targetSession)
  try {
    return cookiesSentToOrigin(await store.readAllCdpCookies(), url)
  } finally {
    store.dispose()
  }
}

/** Writes a handed-over origin's cookies into a Load here page's `targetSession`; they replace older values there.
 *  Rows another origin would get are dropped, whatever the sender claimed. */
export async function writeOriginCookieHandoff(
  targetSession: Session,
  rawUrl: string,
  cookies: readonly unknown[]
): Promise<{ copied: number }> {
  // Never a profile's shared jar: there every page, and every agent, would read them.
  if (!isEphemeralBrowserSession(targetSession)) {
    throw new BrowserError('invalid_argument', 'Only a Load here page takes handed-over cookies.')
  }
  const url = originCookieHandoffUrl(rawUrl)
  const valid = url ? cookiesSentToOrigin(cookies, url) : []
  const counts = await mergeCdpCookiesIntoSession(valid, targetSession, { overwrite: true })
  return { copied: counts.copied }
}
