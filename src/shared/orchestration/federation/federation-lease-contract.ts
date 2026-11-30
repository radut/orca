/** Coordinator-held leases on paired worker servers. The coordinator dials its servers, so the lease lives
 *  here and each answered probe renews it. Silence alone only makes a lease suspect: lost needs evidence
 *  that the server is gone (an environment evidence provider, or the user), so a network cut never
 *  re-places work that is still running. */
export type FederationServerLeaseState = 'live' | 'suspect' | 'lost'

/** restarted: the server answers as a new incarnation and no longer runs this worker (resume in place).
 *  lost: its server is lost, or was replaced by a different peer. */
export type FederationDispatchLeaseState = 'live' | 'suspect' | 'restarted' | 'lost'

export type FederationDispatchKind = 'federated' | 'remote_owned'

export type FederationLostReason =
  | 'evidence_gone'
  | 'user_confirmed'
  | 'peer_changed'
  | 'server_removed'

/** What an environment evidence provider says about a server it can see, e.g. its pod. */
export type FederationLeaseEvidence = {
  verdict: 'gone' | 'present' | 'unknown'
  /** Free-form provider facts (pod UID, phase, node, taint); ids only, never secrets. */
  facts?: Record<string, string>
  observedAt: string
}

export type FederationServerLease = {
  environmentId: string
  environmentName: string | null
  state: FederationServerLeaseState
  /** The runtime incarnation that last answered. */
  runtimeId: string | null
  /** The host or container incarnation that last answered; a change means its terminals are gone. */
  hostIncarnation: string | null
  lastSeenAt: string | null
  suspectSince: string | null
  lostAt: string | null
  lostReason: FederationLostReason | null
  evidence: FederationLeaseEvidence | null
}

/** resumed: relaunched in place after a restart; the lease goes back to live and watches again. */
export type FederationLeaseResolution =
  | { kind: 'replaced'; replacementDispatchId: string; at: string }
  | { kind: 'resumed'; at: string }
  | { kind: 'moving'; at: string }
  | { kind: 'abandoned'; at: string }

export type FederationDispatchLease = {
  dispatchId: string
  runId: string | null
  taskId: string | null
  environmentId: string
  environmentName: string | null
  kind: FederationDispatchKind
  /** The remote run link, for a remote-owned dispatch. */
  conversationId: string | null
  worktreeId: string | null
  agent: string | null
  state: FederationDispatchLeaseState
  /** The server's runtime incarnation that last answered for it. */
  runtimeId: string | null
  /** The host incarnation it was last seen running under. */
  hostIncarnation: string | null
  lastSeenAt: string | null
  changedAt: string
  reason: FederationLostReason | 'server_restarted' | 'server_silent' | null
  resolution: FederationLeaseResolution | null
  evidence: FederationLeaseEvidence | null
}

export type FederationLeaseEvent =
  | { kind: 'server_suspect'; lease: FederationServerLease }
  | { kind: 'server_lost'; lease: FederationServerLease; dispatchIds: string[] }
  | { kind: 'server_recovered'; lease: FederationServerLease }
  | { kind: 'server_restarted'; lease: FederationServerLease; previousRuntimeId: string }
  | { kind: 'dispatch_restarted'; lease: FederationDispatchLease }
  | { kind: 'dispatch_lost'; lease: FederationDispatchLease }
  /** Answered again before anyone resolved it: cancel a re-place in flight. */
  | { kind: 'dispatch_recovered'; lease: FederationDispatchLease }
  /** Answered again after it was resolved as replaced: the old copy still runs and must be stopped. */
  | { kind: 'dispatch_zombie_seen'; lease: FederationDispatchLease }

export type FederationLeaseList = {
  servers: FederationServerLease[]
  dispatches: FederationDispatchLease[]
}
