/** `host-only` names a server but no repository; `incomplete` is left to the host's own check. */
export type CloneUrlShape = 'repo' | 'host-only' | 'incomplete'

const SCHEME_URL = /^([a-z][\w+.-]*):\/\/([^/]*)(.*)$/i
// scp-like `user@host:path`; a one-letter host is a Windows drive, not a server.
const SCP_URL = /^(?:[^@/:\s]+@)?(\[[^\]]+\]|[^:/\s]{2,}):(.*)$/
const LOCAL_PATH = /^(\/|~|\\\\|[A-Za-z]:[\\/])/

function hasRepoPath(path: string): boolean {
  return path.replace(/\.git\/?$/, '').replace(/^[/\\]+|[/\\]+$/g, '') !== ''
}

/** Instant phone-side shape check; repo.checkCloneTarget and the clone stay authoritative. */
export function cloneUrlShape(raw: string): CloneUrlShape {
  const url = raw.trim()
  if (!url || /\s/.test(url)) {
    return url ? 'host-only' : 'incomplete'
  }
  const scheme = SCHEME_URL.exec(url)
  if (scheme) {
    const [, protocol, authority, path] = scheme
    if (protocol.toLowerCase() === 'file') {
      return hasRepoPath(`${authority}${path}`) ? 'repo' : 'host-only'
    }
    const host = authority.replace(/^[^@]*@/, '')
    if (!host) {
      return 'incomplete'
    }
    return hasRepoPath(path) ? 'repo' : 'host-only'
  }
  if (LOCAL_PATH.test(url)) {
    return 'repo'
  }
  const scp = SCP_URL.exec(url)
  if (scp) {
    return hasRepoPath(scp[2]) ? 'repo' : 'host-only'
  }
  return 'incomplete'
}
