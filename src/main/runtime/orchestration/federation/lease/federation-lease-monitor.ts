import { mapWithConcurrency } from '../../../../../shared/concurrency/map-with-concurrency'
import type {
  FederationDispatchLease,
  FederationLeaseEvent,
  FederationLeaseList,
  FederationLeaseResolution,
  FederationServerLease
} from '../../../../../shared/orchestration/federation/federation-lease-contract'
import type { OrchestrationDb } from '../../db/orchestration-db'
import {
  ensureDispatchLease,
  forgetDispatchLeases,
  listDispatchLeases,
  listServerLeases,
  readDispatchLease,
  readServerLease,
  reopenDispatchLease,
  resolveDispatchLease,
  type StoredDispatchLease
} from '../../db/federation/federation-lease-store'
import {
  listActiveLeasedDispatches,
  readLeasedDispatchFacts
} from '../../db/federation/leased-dispatch-facts'
import type { OrchestrationEnvironmentTransport } from '../environment-transport'
import { commitServerProbe } from './federation-lease-commit'
import type { FederationLeaseEvidenceProvider } from './federation-lease-evidence'
import { probeLeasedServer, type FederationLeaseConfig } from './federation-lease-probe'
import { presentDispatchLease } from './federation-lease-transitions'

const PROBE_CONCURRENCY = 4

export type FederationLeaseDeps = {
  db: () => OrchestrationDb
  transport: () => OrchestrationEnvironmentTransport | null
  evidence: FederationLeaseEvidenceProvider | null
  config: FederationLeaseConfig
  now?: () => number
}

/** Settled for good here. A replaced one stays probed until its host reports the old copy settled,
 *  unless evidence says its server is gone for good: the copy cannot run without it. */
function needsNoProbe(
  lease: StoredDispatchLease | null,
  server: FederationServerLease | null
): boolean {
  const kind = lease?.resolution?.kind
  return (
    kind === 'abandoned' ||
    (kind === 'replaced' && server?.state === 'lost' && server.lostReason === 'evidence_gone')
  )
}

/** Holds a lease on every paired server running this Orca's work and raises events on its changes.
 *  The probe loop runs only while such work exists; ensure() restarts it. */
export class FederationLeaseMonitor {
  private readonly listeners = new Set<(event: FederationLeaseEvent) => void>()
  private readonly lastEvidenceAt = new Map<string, number>()
  private readonly watchedSince: number
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  // An ensure() that came while a probe ran: schedule again when it ends, whatever its generation.
  private rearm = false
  // A probe started under an older generation or database neither writes nor publishes.
  private generation = 0

  constructor(private readonly deps: FederationLeaseDeps) {
    this.watchedSince = this.now()
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  ensure(): void {
    if (this.running) {
      this.rearm = true
    } else if (!this.timer) {
      this.schedule(0)
    }
  }

  stop(): void {
    this.generation += 1
    this.rearm = false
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
      const active = new Set(listActiveLeasedDispatches(this.deps.db()).map((f) => f.dispatchId))
      for (const lease of this.list().dispatches) {
        if (!active.has(lease.dispatchId)) {
          continue
        }
        const waiting = lease.state === 'lost' || lease.state === 'restarted'
        if (lease.resolution === null && waiting) {
          listener({ kind: lease.state === 'lost' ? 'dispatch_lost' : 'dispatch_restarted', lease })
        } else if (lease.resolution?.kind === 'replaced' && lease.state === 'live') {
          listener({ kind: 'dispatch_zombie_seen', lease })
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

  /** Compare-and-set: true only for the one caller that resolved it. Only an unresolved lease can be
   *  taken; a 'moving' one is settled (replaced or abandoned) only with the operationId that took it. */
  resolve(
    dispatchId: string,
    resolution: FederationLeaseResolution,
    options: { movingOperationId?: string } = {}
  ): boolean {
    const db = this.deps.db()
    const facts = readLeasedDispatchFacts(db, dispatchId)
    if (!facts) {
      return false
    }
    ensureDispatchLease(db, facts, new Date(this.now()).toISOString())
    const won = resolveDispatchLease(db, dispatchId, resolution, options.movingOperationId)
    if (won && resolution.kind === 'resumed') {
      reopenDispatchLease(db, dispatchId, resolution.at)
    }
    return won
  }

  /** The user, or a controller that fenced the server, says it is gone. */
  confirmServerLost(environmentId: string): FederationServerLease | null {
    const db = this.deps.db()
    const events = commitServerProbe(db, {
      environmentId,
      environmentName: readServerLease(db, environmentId)?.environmentName ?? null,
      outcome: { kind: 'lost', reason: 'user_confirmed' },
      evidence: null,
      now: this.now(),
      watchedSince: this.watchedSince,
      suspectAfterMs: this.deps.config.suspectAfterMs
    })
    events.forEach((event) => this.emit(event))
    return readServerLease(db, environmentId)
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => void this.tick(), delayMs)
    this.timer.unref?.()
  }

  private async tick(): Promise<void> {
    this.timer = null
    this.running = true
    const generation = this.generation
    let hasWork = false
    try {
      hasWork = await this.probeAll(generation)
    } catch (error) {
      console.warn('[orchestration] Federation lease probe failed:', error)
      hasWork = true
    } finally {
      this.running = false
    }
    if (this.rearm) {
      this.rearm = false
      this.schedule(0)
    } else if (hasWork && generation === this.generation) {
      this.schedule(this.deps.config.probeIntervalMs)
    }
  }

  private async probeAll(generation: number): Promise<boolean> {
    const transport = this.deps.transport()
    if (!transport) {
      return false
    }
    const db = this.deps.db()
    const work = listActiveLeasedDispatches(db)
    this.forgetInactive(db, new Set(work.map((facts) => facts.dispatchId)))
    const servers = new Map<string, string | null>()
    const probed = new Set<string>()
    for (const facts of work) {
      probed.add(facts.dispatchId)
      const server = readServerLease(db, facts.environmentId)
      if (!needsNoProbe(readDispatchLease(db, facts.dispatchId), server)) {
        servers.set(facts.environmentId, facts.environmentName)
      }
    }
    await mapWithConcurrency([...servers], PROBE_CONCURRENCY, async ([environmentId, name]) => {
      const timeoutMs = this.deps.config.probeTimeoutMs
      const outcome = await probeLeasedServer(transport, timeoutMs, environmentId)
      const suspect = readServerLease(db, environmentId)?.state === 'suspect'
      const evidence =
        outcome.kind === 'unreachable' && suspect
          ? await this.readEvidence(environmentId, name)
          : null
      if (generation !== this.generation || this.deps.db() !== db) {
        return
      }
      const events = commitServerProbe(db, {
        environmentId,
        environmentName: name,
        outcome,
        evidence,
        probedDispatchIds: probed,
        now: this.now(),
        watchedSince: this.watchedSince,
        suspectAfterMs: this.deps.config.suspectAfterMs
      })
      events.forEach((event) => this.emit(event))
    })
    return servers.size > 0
  }

  /** Work that settled or was removed needs no lease; a lost one on a server that never comes back
   *  stays active on this Orca, so it keeps its row until its consumer resolves it. */
  private forgetInactive(db: OrchestrationDb, active: ReadonlySet<string>): void {
    forgetDispatchLeases(
      db,
      listDispatchLeases(db)
        .filter((lease) => !active.has(lease.dispatchId))
        .map((lease) => lease.dispatchId)
    )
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
