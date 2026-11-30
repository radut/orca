import { mapWithConcurrency } from '../../../../../shared/concurrency/map-with-concurrency'
import type {
  FederationDispatchLease,
  FederationLeaseEvent,
  FederationLeaseList,
  FederationLeaseResolution,
  FederationServerLease
} from '../../../../../shared/orchestration/federation/federation-lease-contract'
import type { RuntimeStatus } from '../../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  ensureDispatchLease,
  listDispatchLeases,
  listServerLeases,
  readDispatchLease,
  readServerLease,
  reopenDispatchLease,
  resolveDispatchLease,
  writeDispatchLease,
  writeServerLease,
  type LeasedDispatchFacts
} from '../../db/federation/federation-lease-store'
import {
  listActiveLeasedDispatches,
  readLeasedDispatchFacts
} from '../../db/federation/leased-dispatch-facts'
import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import type { FederationLeaseEvidenceProvider } from './federation-lease-evidence'
import {
  presentDispatchLease,
  stepDispatchLease,
  stepServerLease,
  type FederationProbeOutcome
} from './federation-lease-transitions'

export type FederationLeaseConfig = {
  probeIntervalMs: number
  probeTimeoutMs: number
  suspectAfterMs: number
  evidenceIntervalMs: number
}

export function federationLeaseConfig(env: NodeJS.ProcessEnv = process.env): FederationLeaseConfig {
  const ms = (value: string | undefined, fallback: number, min: number) => {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed >= min ? parsed : fallback
  }
  const probeIntervalMs = ms(env.ORCA_FEDERATION_LEASE_PROBE_MS, 10_000, 1_000)
  return {
    probeIntervalMs,
    probeTimeoutMs: Math.min(8_000, probeIntervalMs),
    // Three missed probes, so one slow answer is never suspect.
    suspectAfterMs: ms(env.ORCA_FEDERATION_LEASE_SUSPECT_MS, 45_000, 3 * probeIntervalMs),
    evidenceIntervalMs: ms(env.ORCA_FEDERATION_LEASE_EVIDENCE_MS, 30_000, 5_000)
  }
}

const PROBE_CONCURRENCY = 4
// Renewals of an unchanged live dispatch are written at most this often.
const RENEWAL_WRITE_INTERVAL_MS = 60_000

export type FederationLeaseDeps = {
  db: () => OrchestrationDb
  transport: () => OrchestrationEnvironmentTransport | null
  evidence: FederationLeaseEvidenceProvider | null
  config: FederationLeaseConfig
  now?: () => number
}

/** Holds a lease on every paired server running this Orca's work and raises events on its changes.
 *  The probe loop runs only while such work exists; ensure() restarts it. */
export class FederationLeaseMonitor {
  private readonly listeners = new Set<(event: FederationLeaseEvent) => void>()
  private readonly lastEvidenceAt = new Map<string, number>()
  private readonly watchedSince: number
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private stopped = false

  constructor(private readonly deps: FederationLeaseDeps) {
    this.watchedSince = this.now()
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  ensure(): void {
    this.stopped = false
    if (!this.timer && !this.running) {
      this.schedule(0)
    }
  }

  stop(): void {
    this.stopped = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  subscribe(
    listener: (event: FederationLeaseEvent) => void,
    options: { replayLost?: boolean } = {}
  ): () => void {
    this.listeners.add(listener)
    if (options.replayLost) {
      for (const lease of this.list().dispatches) {
        if (lease.resolution === null && (lease.state === 'lost' || lease.state === 'restarted')) {
          listener({ kind: lease.state === 'lost' ? 'dispatch_lost' : 'dispatch_restarted', lease })
        }
      }
    }
    return () => this.listeners.delete(listener)
  }

  list(): FederationLeaseList {
    const db = this.deps.db()
    return {
      servers: listServerLeases(db),
      dispatches: listDispatchLeases(db).map((stored) =>
        presentDispatchLease(stored, readLeasedDispatchFacts(db, stored.dispatchId))
      )
    }
  }

  getDispatchLease(dispatchId: string): FederationDispatchLease | null {
    const db = this.deps.db()
    const stored = readDispatchLease(db, dispatchId)
    return stored ? presentDispatchLease(stored, readLeasedDispatchFacts(db, dispatchId)) : null
  }

  /** Compare-and-set: true only for the one caller that resolved it. 'moving' marks a deliberate move
   *  before its stop, so no lost event follows; a later replaced or abandoned settles it. */
  resolve(dispatchId: string, resolution: FederationLeaseResolution): boolean {
    const db = this.deps.db()
    const facts = readLeasedDispatchFacts(db, dispatchId)
    if (!facts) {
      return false
    }
    ensureDispatchLease(db, facts, new Date(this.now()).toISOString())
    const won = resolveDispatchLease(db, dispatchId, resolution)
    if (won && resolution.kind === 'resumed') {
      reopenDispatchLease(db, dispatchId, resolution.at)
    }
    return won
  }

  /** The user, or a controller that fenced the server, says it is gone. */
  async confirmServerLost(environmentId: string): Promise<FederationServerLease | null> {
    const db = this.deps.db()
    const work = listActiveLeasedDispatches(db).filter((d) => d.environmentId === environmentId)
    const prev = readServerLease(db, environmentId)
    if (!prev && work.length === 0) {
      return null
    }
    await this.apply(
      environmentId,
      prev?.environmentName ?? work[0]?.environmentName ?? null,
      work,
      {
        kind: 'lost',
        reason: 'user_confirmed'
      }
    )
    return readServerLease(db, environmentId)
  }

  private schedule(delayMs: number): void {
    if (this.stopped) {
      return
    }
    this.timer = setTimeout(() => void this.tick(), delayMs)
    this.timer.unref?.()
  }

  private async tick(): Promise<void> {
    this.timer = null
    this.running = true
    let hasWork = false
    try {
      hasWork = await this.probeAll()
    } catch (error) {
      console.warn('[orchestration] Federation lease probe failed:', error)
      hasWork = true
    } finally {
      this.running = false
    }
    if (hasWork) {
      this.schedule(this.deps.config.probeIntervalMs)
    }
  }

  private async probeAll(): Promise<boolean> {
    const transport = this.deps.transport()
    if (!transport) {
      return false
    }
    const work = listActiveLeasedDispatches(this.deps.db())
    const byServer = new Map<string, LeasedDispatchFacts[]>()
    for (const facts of work) {
      byServer.set(facts.environmentId, [...(byServer.get(facts.environmentId) ?? []), facts])
    }
    await mapWithConcurrency([...byServer], PROBE_CONCURRENCY, async ([environmentId, facts]) => {
      const outcome = await this.probe(transport, environmentId, facts)
      await this.apply(environmentId, facts[0]?.environmentName ?? null, facts, outcome)
    })
    return byServer.size > 0
  }

  private async probe(
    transport: OrchestrationEnvironmentTransport,
    environmentId: string,
    facts: readonly LeasedDispatchFacts[]
  ): Promise<FederationProbeOutcome> {
    try {
      if ((await transport.hasEnvironment?.(environmentId)) === false) {
        return { kind: 'lost', reason: 'server_removed' }
      }
      const server = await transport.resolve(environmentId)
      const expected = new Set(facts.flatMap((f) => (f.peerFingerprint ? [f.peerFingerprint] : [])))
      if (expected.size > 0 && !expected.has(server.peerFingerprint)) {
        return { kind: 'lost', reason: 'peer_changed' }
      }
      const response = await transport.call(
        environmentId,
        'status.get',
        undefined,
        this.deps.config.probeTimeoutMs
      )
      if (!response.ok) {
        return { kind: 'unreachable' }
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: status.get answers RuntimeStatus; only optional fields are read.
      const status = response.result as Partial<RuntimeStatus> | undefined
      return {
        kind: 'answered',
        runtimeId: response._meta.runtimeId,
        hostIncarnation: typeof status?.hostIncarnation === 'string' ? status.hostIncarnation : null
      }
    } catch {
      // Never lost on an error of ours or the network: silence only makes the lease suspect.
      return { kind: 'unreachable' }
    }
  }

  private async apply(
    environmentId: string,
    environmentName: string | null,
    work: readonly LeasedDispatchFacts[],
    outcome: FederationProbeOutcome
  ): Promise<void> {
    const db = this.deps.db()
    const prev = readServerLease(db, environmentId)
    const evidence =
      outcome.kind === 'unreachable' && prev?.state === 'suspect'
        ? await this.readEvidence(environmentId, environmentName)
        : null
    const now = this.now()
    const step = stepServerLease(prev, {
      environmentId,
      environmentName,
      outcome,
      evidence,
      now,
      watchedSince: this.watchedSince,
      suspectAfterMs: this.deps.config.suspectAfterMs
    })
    writeServerLease(db, step.lease)
    const dispatchEvents: FederationLeaseEvent[] = []
    for (const facts of work) {
      ensureDispatchLease(db, facts, new Date(now).toISOString())
      const stored = readDispatchLease(db, facts.dispatchId)
      if (!stored) {
        continue
      }
      const next = stepDispatchLease(stored, step, now)
      const renewalDue =
        now - (Date.parse(stored.lastSeenAt ?? '') || 0) >= RENEWAL_WRITE_INTERVAL_MS ||
        stored.hostIncarnation !== next.lease.hostIncarnation
      if (next.changed || renewalDue) {
        writeDispatchLease(db, next.lease)
      }
      if (next.event) {
        dispatchEvents.push({
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: every dispatch event kind carries exactly a dispatch lease.
          kind: next.event as 'dispatch_lost',
          lease: presentDispatchLease(next.lease, facts)
        })
      }
    }
    for (const event of step.events) {
      this.emit(
        event.kind === 'server_lost'
          ? { ...event, dispatchIds: work.map((facts) => facts.dispatchId) }
          : event
      )
    }
    for (const event of dispatchEvents) {
      this.emit(event)
    }
  }

  private async readEvidence(environmentId: string, environmentName: string | null) {
    const provider = this.deps.evidence
    const last = this.lastEvidenceAt.get(environmentId) ?? 0
    if (!provider || this.now() - last < this.deps.config.evidenceIntervalMs) {
      return null
    }
    this.lastEvidenceAt.set(environmentId, this.now())
    return await provider({ environmentId, environmentName })
  }

  private emit(event: FederationLeaseEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch (error) {
        console.warn('[orchestration] Federation lease listener failed:', error)
      }
    }
  }
}
