import type { OrchestrationDb } from '../../../../../orchestration/db/orchestration-db'

/** A remote worker this coordinator replaced: its server's conversation and Dispatch. */
export type SupersededWorker = { conversationId: string; dispatchId: string }

type SupersededHook = (db: OrchestrationDb, worker: SupersededWorker) => void

const hooks: SupersededHook[] = []

/** Other parts of the coordinator (account relay tokens) end what they gave a worker once it is replaced. */
export function onWorkerSuperseded(hook: SupersededHook): () => void {
  hooks.push(hook)
  return () => {
    const at = hooks.indexOf(hook)
    if (at !== -1) {
      hooks.splice(at, 1)
    }
  }
}

export function noteWorkerSuperseded(db: OrchestrationDb, worker: SupersededWorker): void {
  for (const hook of hooks) {
    try {
      hook(db, worker)
    } catch (error) {
      console.warn('[orchestration] a superseded-worker hook failed', worker, error)
    }
  }
}
