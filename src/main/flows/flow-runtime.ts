import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { FlowStore, flowStoreFile } from './flow-store'
import { FlowRunner } from './flow-runner'
import { FlowDrafts } from './flow-drafts'
import { setFlowSessionHook } from './flow-session-hook'

type FlowServices = { runner: FlowRunner; drafts: FlowDrafts }

const services = new WeakMap<object, Promise<FlowServices>>()

/** The runtime's flow services, once flows.json has loaded. */
export function flowServices(runtime: OrcaRuntimeService): Promise<FlowServices> {
  let found = services.get(runtime)
  if (!found) {
    const store = new FlowStore(flowStoreFile(getAppEnvironment().getPath('userData')))
    const runner = new FlowRunner(runtime, store)
    const ready = { runner, drafts: new FlowDrafts(runtime) }
    found = store.ready().then(() => ready)
    services.set(runtime, found)
    setFlowSessionHook(runtime, (sessionId) => {
      const run = store.listRuns().find((entry) => entry.sessionId === sessionId)
      if (run && run.stoppedAt === null) {
        runner.advance(run.id).catch((error: unknown) => console.warn('[flows]', error))
      }
    })
  }
  return found
}
