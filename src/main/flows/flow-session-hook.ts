// Kept apart from the flow runner so the runtime's database binding loads none of it.
const FLOW_SESSION_PREFIX = 'aflow_'
const hooks = new WeakMap<object, (sessionId: string) => void>()
const resumed = new WeakSet<object>()

export function setFlowSessionHook(runtime: object, hook: (sessionId: string) => void): void {
  hooks.set(runtime, hook)
}

/** A flow run's worker changed; the runner, once loaded, starts what its steps now allow. */
export function noteFlowSessionWorkersChanged(runtime: object, sessionId: string): void {
  if (sessionId.startsWith(FLOW_SESSION_PREFIX)) {
    hooks.get(runtime)?.(sessionId)
  }
}

/** Once per runtime, after its orchestration database binds: carry on runs left going. */
export function resumeFlowRunsOnce(runtime: object, resume: () => Promise<void>): void {
  if (resumed.has(runtime)) {
    return
  }
  resumed.add(runtime)
  const timer = setTimeout(() => {
    resume().catch((error: unknown) => console.warn('[flows] resume failed', error))
  }, 5_000)
  timer.unref?.()
}
