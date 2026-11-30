import type { OrchestrationDb } from '../db/orchestration-db'
import { listOpenHostJobs } from '../db/hosts/host-job-store'
import { listPoolMembers } from '../db/hosts/host-pool-store'
import { COORDINATOR_HOST_ID } from '../../../../shared/orchestration/hosts/host-registry-contract'

/** A runtime that may carry the liveness lease monitor (absent in builds without it). */
export type LivenessRuntime = {
  getOrchestrationDb(): OrchestrationDb
  getFederationLeases?: () => unknown
}

type Callable = (...args: never[]) => unknown

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function method(owner: unknown, name: string): Callable | null {
  if (!isRecord(owner)) {
    return null
  }
  const fn = owner[name]
  return typeof fn === 'function' ? (...args: never[]) => Reflect.apply(fn, owner, args) : null
}

function monitorOf(runtime: LivenessRuntime): unknown {
  return typeof runtime.getFederationLeases === 'function' ? runtime.getFederationLeases() : null
}

const hooked = new WeakSet<object>()

/**
 * Tells liveness what the registry knows: servers running this coordinator's command jobs (they
 * keep a lease with no worker there), pool members suspended on purpose (away, never lost by
 * silence), and which servers pool evidence covers. Once per runtime; skipped without liveness.
 */
export function installHostLivenessHooks(runtime: LivenessRuntime): void {
  if (hooked.has(runtime)) {
    return
  }
  const monitor = monitorOf(runtime)
  const providers = isRecord(monitor) ? monitor.providers : null
  const registerBusy = method(providers, 'registerBusyServers')
  const registerAway = method(monitor, 'registerAwayProvider')
  const registerEvidence = method(providers, 'registerEvidenceScope')
  if (!registerBusy && !registerAway && !registerEvidence) {
    return
  }
  hooked.add(runtime)
  const db = () => runtime.getOrchestrationDb()
  const busy = (): ReadonlySet<string> =>
    new Set(
      listOpenHostJobs(db())
        .map((job) => job.environmentId)
        .filter((environmentId) => environmentId !== COORDINATOR_HOST_ID)
    )
  // Suspended on purpose by its pool: not dialled, and never lost by its silence.
  const away = (): Map<string, 'pool_suspended'> =>
    new Map(
      listPoolMembers(db()).flatMap((member) =>
        member.environmentId && SLEEPING.has(member.state)
          ? [[member.environmentId, 'pool_suspended' as const]]
          : []
      )
    )
  // Pool members are the servers the recipe's evidence (e.g. their pods) can speak for.
  const evidenceScope = (): ReadonlySet<string> =>
    new Set(listPoolMembers(db()).flatMap((member) => member.environmentId ?? []))
  if (registerBusy) {
    Reflect.apply(registerBusy, undefined, [busy])
  }
  if (registerAway) {
    Reflect.apply(registerAway, undefined, [away])
  }
  if (registerEvidence) {
    Reflect.apply(registerEvidence, undefined, [evidenceScope])
  }
}

const SLEEPING: ReadonlySet<string> = new Set(['suspending', 'suspended', 'resuming'])

/** Starts liveness's probe loop now (e.g. a job just started on a server it was not watching). */
export function ensureHostLeases(runtime: LivenessRuntime): void {
  installHostLivenessHooks(runtime)
  method(monitorOf(runtime), 'ensure')?.()
}
