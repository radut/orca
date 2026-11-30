import type {
  FederationDispatchLease,
  FederationLeaseEvent,
  FederationLeaseEvidence,
  FederationLostReason,
  FederationServerCondition,
  FederationServerLease
} from '../../../../../shared/orchestration/federation/federation-lease-contract'
import type { StoredDispatchLease } from '../../db/federation/federation-lease-store'

/** What one probe of a paired server found. */
export type FederationProbeOutcome =
  | { kind: 'answered'; runtimeId: string; hostIncarnation: string | null; peerFingerprint: string }
  /** condition: the server was unpaired here; still only silence until evidence or the user says lost. */
  | { kind: 'unreachable'; condition?: FederationServerCondition }
  | { kind: 'lost'; reason: FederationLostReason }

export type ServerStepInput = {
  environmentId: string
  environmentName: string | null
  outcome: FederationProbeOutcome
  /** Only read while the lease is suspect; a gone verdict is what turns silence into lost. */
  evidence: FederationLeaseEvidence | null
  now: number
  /** No lease lapses from before the monitor started, so a coordinator restart is not a mass loss. */
  watchedSince: number
  suspectAfterMs: number
}

export type ServerStep = {
  lease: FederationServerLease
  events: FederationLeaseEvent[]
  /** The host restarted: work it ran before is gone unless something resumed it. */
  hostRestarted: boolean
}

const iso = (ms: number): string => new Date(ms).toISOString()

/** How often a replaced dispatch that still answers is reported again. */
export const ZOMBIE_REPEAT_MS = 60_000

export function stepServerLease(
  prev: FederationServerLease | null,
  input: ServerStepInput
): ServerStep {
  const base: FederationServerLease = prev ?? {
    environmentId: input.environmentId,
    environmentName: input.environmentName,
    state: 'live',
    runtimeId: null,
    hostIncarnation: null,
    lastSeenAt: null,
    suspectSince: null,
    lostAt: null,
    lostReason: null,
    condition: null,
    evidence: null
  }
  const named = {
    ...base,
    environmentName: input.environmentName ?? base.environmentName,
    condition:
      input.outcome.kind === 'unreachable' ? (input.outcome.condition ?? null) : base.condition
  }
  const { outcome } = input
  if (outcome.kind === 'answered') {
    return answeredStep(named, outcome, input.now)
  }
  // An explicit decision always stands, even on a lost server: it re-stamps the loss, so work started since is covered.
  if (outcome.kind === 'lost') {
    return lostStep(named, outcome.reason, input.evidence, input.now)
  }
  if (named.state === 'lost') {
    return { lease: named, events: [], hostRestarted: false }
  }
  const lastSeen = Math.max(Date.parse(named.lastSeenAt ?? '') || 0, input.watchedSince)
  if (input.now - lastSeen < input.suspectAfterMs) {
    return { lease: named, events: [], hostRestarted: false }
  }
  if (named.state === 'suspect' && input.evidence?.verdict === 'gone') {
    return lostStep(named, 'evidence_gone', input.evidence, input.now)
  }
  if (named.state === 'suspect') {
    return {
      lease: input.evidence ? { ...named, evidence: input.evidence } : named,
      events: [],
      hostRestarted: false
    }
  }
  const suspect: FederationServerLease = {
    ...named,
    state: 'suspect',
    suspectSince: iso(input.now),
    evidence: input.evidence ?? named.evidence
  }
  return {
    lease: suspect,
    events: [{ kind: 'server_suspect', lease: suspect }],
    hostRestarted: false
  }
}

function answeredStep(
  prev: FederationServerLease,
  outcome: Extract<FederationProbeOutcome, { kind: 'answered' }>,
  now: number
): ServerStep {
  const lease: FederationServerLease = {
    ...prev,
    state: 'live',
    runtimeId: outcome.runtimeId,
    hostIncarnation: outcome.hostIncarnation ?? prev.hostIncarnation,
    lastSeenAt: iso(now),
    suspectSince: null,
    lostAt: null,
    lostReason: null,
    condition: null,
    evidence: null
  }
  const events: FederationLeaseEvent[] = []
  if (prev.state !== 'live') {
    events.push({ kind: 'server_recovered', lease })
  }
  if (prev.runtimeId && prev.runtimeId !== outcome.runtimeId) {
    events.push({ kind: 'server_restarted', lease, previousRuntimeId: prev.runtimeId })
  }
  const hostRestarted =
    prev.hostIncarnation !== null &&
    outcome.hostIncarnation !== null &&
    prev.hostIncarnation !== outcome.hostIncarnation
  return { lease, events, hostRestarted }
}

function lostStep(
  prev: FederationServerLease,
  reason: FederationLostReason,
  evidence: FederationLeaseEvidence | null,
  now: number
): ServerStep {
  const lease: FederationServerLease = {
    ...prev,
    state: 'lost',
    lostAt: iso(now),
    lostReason: reason,
    evidence: evidence ?? prev.evidence
  }
  // dispatchIds are filled in by the monitor, which knows the server's work.
  return { lease, events: [{ kind: 'server_lost', lease, dispatchIds: [] }], hostRestarted: false }
}

export type DispatchStep = {
  lease: StoredDispatchLease
  /** The event to raise, already filtered by the lease's resolution. */
  event: FederationLeaseEvent['kind'] | null
  changed: boolean
}

/** Moves one dispatch's lease after its server's step. A resolved lease never raises lost or restarted
 *  again; one resolved as replaced that answers again is a zombie the consumer must stop. */
export function stepDispatchLease(
  prev: StoredDispatchLease,
  server: ServerStep,
  now: number,
  /** False when the server answering is not the one the dispatch was started on: no renewal. */
  peerMatches = true
): DispatchStep {
  const resolution = prev.resolution?.kind ?? null
  const settledByConsumer = resolution !== null && resolution !== 'resumed'
  const at = iso(now)
  const move = (
    patch: Partial<StoredDispatchLease>,
    event: FederationLeaseEvent['kind'] | null
  ): DispatchStep => ({
    lease: { ...prev, ...patch, changedAt: at },
    event: settledByConsumer && event !== 'dispatch_zombie_seen' ? null : event,
    changed: true
  })
  const { lease: serverLease } = server
  // Only work that existed when the loss was decided inherits it; work started since is merely unconfirmed.
  const startedAfterLoss =
    serverLease.state === 'lost' &&
    (Date.parse(prev.changedAt) || 0) > (Date.parse(serverLease.lostAt ?? '') || 0)
  if (startedAfterLoss) {
    return prev.state === 'live'
      ? move({ state: 'suspect', reason: 'server_silent' }, null)
      : { lease: prev, event: null, changed: false }
  }
  if (serverLease.state === 'lost') {
    return prev.state === 'lost'
      ? { lease: prev, event: null, changed: false }
      : move(
          { state: 'lost', reason: serverLease.lostReason, evidence: serverLease.evidence },
          'dispatch_lost'
        )
  }
  if (serverLease.state === 'suspect') {
    return prev.state === 'live'
      ? move({ state: 'suspect', reason: 'server_silent' }, null)
      : { lease: prev, event: null, changed: false }
  }
  if (!peerMatches) {
    return prev.state === 'live'
      ? move({ state: 'suspect', reason: 'peer_changed' }, null)
      : { lease: prev, event: null, changed: false }
  }
  const seen: Partial<StoredDispatchLease> = {
    runtimeId: serverLease.runtimeId,
    hostIncarnation: serverLease.hostIncarnation,
    lastSeenAt: at
  }
  const ranUnderOlderHost =
    prev.hostIncarnation !== null &&
    serverLease.hostIncarnation !== null &&
    prev.hostIncarnation !== serverLease.hostIncarnation
  if (prev.state === 'lost' && resolution === 'replaced') {
    // Once: it answers as live from now on, and its resolution keeps it from raising lost again.
    return move({ ...seen, state: 'live', reason: null }, 'dispatch_zombie_seen')
  }
  // Until its host reports the old copy settled, it is reported again, so a missed or failed stop is retried.
  if (resolution === 'replaced' && now - (Date.parse(prev.changedAt) || 0) >= ZOMBIE_REPEAT_MS) {
    return move(seen, 'dispatch_zombie_seen')
  }
  // Before the lost check: a deleted pod recreated on the same volume answers as a new host, its agent gone.
  if (ranUnderOlderHost && prev.state !== 'restarted') {
    return move(
      { ...seen, state: 'restarted', reason: 'server_restarted', evidence: null },
      'dispatch_restarted'
    )
  }
  if (prev.state === 'lost') {
    return move({ ...seen, state: 'live', reason: null, evidence: null }, 'dispatch_recovered')
  }
  if (prev.state === 'suspect') {
    return move({ ...seen, state: 'live', reason: null }, null)
  }
  // restarted stays restarted until the consumer resumes it; live just renews.
  return { lease: { ...prev, ...seen }, event: null, changed: false }
}

/** The public shape: the stored lease plus the dispatch's own ids. */
export function presentDispatchLease(
  stored: StoredDispatchLease,
  facts: {
    runId: string | null
    taskId: string | null
    environmentName: string | null
    conversationId: string | null
    worktreeId: string | null
    agent: string | null
  } | null
): FederationDispatchLease {
  return {
    ...stored,
    runId: facts?.runId ?? null,
    taskId: facts?.taskId ?? null,
    environmentName: facts?.environmentName ?? null,
    conversationId: facts?.conversationId ?? null,
    worktreeId: facts?.worktreeId ?? null,
    agent: facts?.agent ?? null
  }
}
