import { combineUnsubscribes } from './combine-unsubscribes'
import type { IPtyProvider, PtySpawnOptions } from '../../../providers/pty/provider-contract'
import type { PtyProcessInfo } from '../../../providers/pty/process-info'
import type { PtySpawnResult } from '../../../providers/pty/spawn-result'
import type { DaemonPtyAdapter } from '../adapter/daemon-pty-adapter'
import { DaemonSessionOwnerResolver } from './daemon-session-owner-resolution'

export class DegradedDaemonOwnerRecovery {
  private readonly attachResolver: DaemonSessionOwnerResolver<IPtyProvider>
  private readonly livenessResolver: DaemonSessionOwnerResolver<DaemonPtyAdapter>

  constructor(
    private readonly readProviders: () => readonly IPtyProvider[],
    private readonly readDaemonAdapters: () => readonly DaemonPtyAdapter[],
    private readonly routes: Map<string, IPtyProvider>,
    private readonly spawnFresh: (opts: PtySpawnOptions) => Promise<PtySpawnResult>
  ) {
    this.attachResolver = new DaemonSessionOwnerResolver<IPtyProvider>([], routes)
    this.livenessResolver = new DaemonSessionOwnerResolver<DaemonPtyAdapter>([], routes)
  }

  resolveFencedOwner = (id: string, incarnationId: string) => {
    this.syncCollections()
    return this.attachResolver.resolveTermination(id, incarnationId)
  }

  spawn = async (opts: PtySpawnOptions): Promise<PtySpawnResult> => {
    this.syncCollections()
    if (opts.attachOnly && opts.sessionId) {
      return await this.attachResolver.spawnAttachOnly({ ...opts, sessionId: opts.sessionId })
    }
    const result = await this.spawnFresh(opts)
    const provider = this.routes.get(result.id)
    if (provider && !result.exitedBeforeSpawnReply) {
      this.recordRoute(result.id, provider, result.incarnationId)
    }
    return result
  }

  observesForeground = (id: string): boolean =>
    this.routes.get(id)?.supportsForegroundObservation?.(id) === true

  getVerifiedRoute = (id: string): IPtyProvider | undefined => {
    this.syncCollections()
    return this.attachResolver.getVerifiedRoute(id)
  }

  hasProvenWslPty = (id: string, expectedIncarnationId?: string): boolean => {
    this.syncCollections()
    return this.attachResolver.hasProvenWslPty(id, expectedIncarnationId)
  }

  probe = async (sessionId: string): Promise<boolean | null> => {
    this.syncCollections()
    return await this.livenessResolver.probe(sessionId)
  }

  discoverRoutes = async (): Promise<void> => {
    this.syncCollections()
    await this.attachResolver.discoverRoutes()
  }

  async listProcesses(
    opts?: Parameters<IPtyProvider['listProcesses']>[0]
  ): Promise<PtyProcessInfo[]> {
    this.syncCollections()
    const ids = opts?.targetOwnerOnly ? opts.ptyIds : undefined
    // Only established routes skip owner resolution; stop and liveness proofs never take this path.
    if (!ids || ids.some((id) => !this.routes.has(id))) {
      return this.attachResolver.listProcesses(opts)
    }
    const owners = new Set(ids.map((id) => this.routes.get(id)!))
    const rows = await Promise.all(
      [...owners].map(async (owner) =>
        (
          await owner.listProcesses({
            ptyIds: ids.filter((id) => this.routes.get(id) === owner),
            targetOwnerOnly: true
          })
        ).filter((row) => ids.includes(row.id) && this.routes.get(row.id) === owner)
      )
    )
    return rows.flat()
  }

  async reconcileOnStartup(validWorktreeIds: Set<string>): Promise<{
    alive: string[]
    killed: string[]
  }> {
    this.syncCollections()
    const alive: string[] = []
    const killed: string[] = []
    const aliveProviders = new Map<string, Set<DaemonPtyAdapter>>()
    for (const adapter of this.readDaemonAdapters()) {
      const result = await adapter.reconcileOnStartup(validWorktreeIds)
      if (!this.readDaemonAdapters().includes(adapter)) {
        continue
      }
      for (const id of result.alive) {
        alive.push(id)
        const providers = aliveProviders.get(id) ?? new Set<DaemonPtyAdapter>()
        providers.add(adapter)
        aliveProviders.set(id, providers)
      }
      killed.push(...result.killed)
    }
    for (const id of new Set([...alive, ...killed])) {
      const providers = aliveProviders.get(id)
      if (providers?.size === 1) {
        this.recordRoute(id, providers.values().next().value!)
      } else {
        this.forgetRoute(id)
      }
    }
    return { alive, killed }
  }

  recordRoute(sessionId: string, provider: IPtyProvider, incarnationId?: string): void {
    this.syncCollections()
    this.attachResolver.recordRoute(sessionId, provider, incarnationId)
    const adapter = this.readDaemonAdapters().find((candidate) => candidate === provider)
    if (adapter) {
      this.livenessResolver.recordRoute(sessionId, adapter, incarnationId)
    }
  }

  forgetRoute(sessionId: string): void {
    this.syncCollections()
    this.attachResolver.forgetRoute(sessionId)
    this.livenessResolver.forgetRoute(sessionId)
  }

  // Why: current's events must flow even while it stays out of inventory until its probe succeeds.
  subscribe(
    fallback: IPtyProvider,
    adapters: DaemonPtyAdapter[],
    legacy: DaemonPtyAdapter[],
    adopt: ((adapter: DaemonPtyAdapter) => void) | undefined,
    data: Parameters<IPtyProvider['onData']>[0],
    exit: Parameters<IPtyProvider['onExit']>[0]
  ): () => void {
    const subscriptions = new Map<IPtyProvider, (() => void)[]>(
      [fallback, ...adapters].map((p) => [p, [p.onData(data), p.onExit(exit)]])
    )
    for (const adapter of adapters) {
      const listeners = subscriptions.get(adapter)!
      if (adapter.onDaemonIdentityChanged) {
        listeners.push(
          adapter.onDaemonIdentityChanged(() => {
            this.attachResolver.invalidateProvider(adapter)
            this.livenessResolver.invalidateProvider(adapter)
          })
        )
      }
      if (!legacy.includes(adapter)) {
        continue
      }
      const release = (retained: boolean) => {
        combineUnsubscribes(listeners)()
        subscriptions.delete(adapter)
        legacy.splice(legacy.indexOf(adapter), 1)
        this.attachResolver.dropProvider(adapter, true)
        this.livenessResolver.dropProvider(adapter, true)
        if (retained && adopt) {
          adopt(adapter)
        } else {
          void adapter.disconnectOnly().catch(() => {})
        }
      }
      if (adapter.isRetainedForChats?.()) {
        release(true)
      } else if (adapter.onLegacyReleased) {
        listeners.push(adapter.onLegacyReleased(release))
      }
    }
    return () => subscriptions.forEach((listeners) => combineUnsubscribes(listeners)())
  }

  // Why: current stays out of inventory until its spawn probe succeeds, then joins the live collections.
  private syncCollections(): void {
    for (const provider of this.readProviders()) {
      this.attachResolver.admitProvider(provider)
    }
    for (const adapter of this.readDaemonAdapters()) {
      this.livenessResolver.admitProvider(adapter)
    }
  }
}
