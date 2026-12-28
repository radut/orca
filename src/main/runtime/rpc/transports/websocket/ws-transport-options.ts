import type { WebSocketSourceGuard } from './source-admission/ws-network-source-guard'

export type WebSocketTransportOptions = {
  host: string
  port: number
  // Why: test-only override. Production uses HEARTBEAT_INTERVAL_MS.
  heartbeatIntervalMs?: number
  // Suspend tests advance wall time independently from timer callbacks.
  heartbeatNow?: () => number
  // Why: test-only override. Production uses PRE_AUTH_TIMEOUT_MS.
  preAuthTimeoutMs?: number
  // Serve browser assets from the pairing server to avoid another listener.
  staticRoot?: string
  // Source-address policy checked at TCP accept; absent admits every source.
  sourceGuard?: WebSocketSourceGuard
  // Retry persisted fallback first so previously paired endpoints remain reachable (STA-1511).
  fallbackPort?: number
  // Explicit serve pins precede stale fallbacks (#8535); defaults retain fallback-first for pairings.
  preferPinnedPort?: boolean
  // Strict serve pins must refuse occupied ports rather than move (#26603).
  requirePinnedPort?: boolean
  // Deterministic rungs precede port 0 to keep fallbacks stable across reboots.
  fallbackLadder?: readonly number[]
}
