import type { OrchestrationDb } from '../db/orchestration-db'
import { listOpenHostJobs } from '../db/hosts/host-job-store'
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
 * Tells liveness which servers run this coordinator's command jobs, so they keep a lease (state,
 * host incarnation) with no worker there. Once per runtime; a build without liveness skips it.
 */
export function installHostLivenessHooks(runtime: LivenessRuntime): void {
  if (hooked.has(runtime)) {
    return
  }
  const monitor = monitorOf(runtime)
  const providers = isRecord(monitor) ? monitor.providers : null
  const registerBusy = method(providers, 'registerBusyServers')
  if (!registerBusy) {
    return
  }
  hooked.add(runtime)
  const busy = (): ReadonlySet<string> =>
    new Set(
      listOpenHostJobs(runtime.getOrchestrationDb())
        .map((job) => job.environmentId)
        .filter((environmentId) => environmentId !== COORDINATOR_HOST_ID)
    )
  Reflect.apply(registerBusy, undefined, [busy])
}

/** Starts liveness's probe loop now (e.g. a job just started on a server it was not watching). */
export function ensureHostLeases(runtime: LivenessRuntime): void {
  installHostLivenessHooks(runtime)
  method(monitorOf(runtime), 'ensure')?.()
}
