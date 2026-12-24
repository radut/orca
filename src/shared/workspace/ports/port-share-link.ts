// orca://ports/share?host=<host key fingerprint>&port=<n>: a host port a paired desktop or a
// teammate opens through its own forward. The link names the port; the host's live share admits it.

export const PORT_SHARE_DURATION_MS = 60 * 60 * 1000

export type PortShare = { port: number; expiresAt: number; link: string }

export type PortShareLink = { hostKeyFingerprint: string; port: number }

const HOST_KEY_FINGERPRINT = /^[0-9a-f]{32}$/

export function formatPortShareLink({ hostKeyFingerprint, port }: PortShareLink): string {
  return `orca://ports/share?host=${hostKeyFingerprint}&port=${port}`
}

export function parsePortShareLink(value: string): PortShareLink | null {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    return null
  }
  if (
    url.protocol !== 'orca:' ||
    `${url.host}${url.pathname}`.replace(/\/$/, '') !== 'ports/share'
  ) {
    return null
  }
  const hostKeyFingerprint = url.searchParams.get('host') ?? ''
  const rawPort = url.searchParams.get('port') ?? ''
  const port = Number(rawPort)
  if (
    !HOST_KEY_FINGERPRINT.test(hostKeyFingerprint) ||
    !/^\d{1,5}$/.test(rawPort) ||
    port < 1 ||
    port > 65_535
  ) {
    return null
  }
  return { hostKeyFingerprint, port }
}
