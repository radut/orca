// The host ports this host's owner shared as links: off until one is made, each live for
// PORT_SHARE_DURATION_MS or until revoked. A teammate's forward reaches a port only while it is shared,
// and its connections close when the share ends.
import { runtimeHostKeyFingerprint } from '../ipc/runtime-environments/catalog/runtime-environment-host-key'
import {
  formatPortShareLink,
  PORT_SHARE_DURATION_MS,
  type PortShare
} from '../../shared/workspace/ports/port-share-link'

type ClosableSocket = { destroy(): unknown; on(event: 'close', listener: () => void): unknown }

type LiveShare = {
  expiresAt: number
  timer: ReturnType<typeof setTimeout>
  sockets: Set<ClosableSocket>
}

const shares = new Map<number, LiveShare>()
let readHostKey: () => string | null = () => null

/** The RPC server owns the pairing key that names this host in a link. */
export function setPortShareHostKey(read: () => string | null): void {
  readHostKey = read
}

function linkFor(port: number): string {
  const key = readHostKey()
  if (!key) {
    throw new Error('Port sharing needs this host to be ready for pairing.')
  }
  return formatPortShareLink({ hostKeyFingerprint: runtimeHostKeyFingerprint(key), port })
}

/** Shares `port` for a fresh period; sharing it again restarts the period. */
export function sharePort(port: number, now = Date.now()): PortShare {
  const link = linkFor(port)
  const current = shares.get(port)
  if (current) {
    clearTimeout(current.timer)
  }
  const expiresAt = now + PORT_SHARE_DURATION_MS
  const timer = setTimeout(() => revokePortShare(port), PORT_SHARE_DURATION_MS)
  timer.unref?.()
  shares.set(port, { expiresAt, timer, sockets: current?.sockets ?? new Set() })
  return { port, expiresAt, link }
}

export function revokePortShare(port: number): boolean {
  const share = shares.get(port)
  if (!share) {
    return false
  }
  shares.delete(port)
  clearTimeout(share.timer)
  for (const socket of share.sockets) {
    socket.destroy()
  }
  return true
}

export function listPortShares(now = Date.now()): PortShare[] {
  const key = readHostKey()
  if (!key) {
    return []
  }
  const fingerprint = runtimeHostKeyFingerprint(key)
  return [...shares]
    .filter(([, share]) => share.expiresAt > now)
    .map(([port, share]) => ({
      port,
      expiresAt: share.expiresAt,
      link: formatPortShareLink({ hostKeyFingerprint: fingerprint, port })
    }))
}

/** Holds a teammate's connection to a shared port, so the share's end closes it; false when unshared. */
export function holdSharedPortConnection<S extends ClosableSocket>(
  port: number,
  open: () => S,
  now = Date.now()
): S | null {
  const share = shares.get(port)
  if (!share || share.expiresAt <= now) {
    return null
  }
  const socket = open()
  share.sockets.add(socket)
  socket.on('close', () => share.sockets.delete(socket))
  return socket
}
