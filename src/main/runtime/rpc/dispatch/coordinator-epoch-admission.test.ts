import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import '../../orchestration/db/contract-constants'
import '../../orchestration/db/messages/mailbox-routing-page'
import '../../orchestration/db/dispatch-row-writer'
import '../../orchestration/db/attempt-outcome-projection'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { RpcRequest } from '../core'
import { coordinatorEpochFence } from './coordinator-epoch-admission'

const META = { runtimeId: 'host-runtime' }
const HOME = 'home-fingerprint'

function hostProcess(dbPath: string) {
  const db = new OrchestrationDb(dbPath)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the fence reads only the orchestration DB.
  const runtime = { getOrchestrationDb: () => db } as unknown as OrcaRuntimeService
  const send = (coordinatorEpoch: unknown, clientKind: 'runtime' | 'mobile' = 'runtime') => {
    const request: RpcRequest = { id: 'r', authToken: '', method: 'status.get', coordinatorEpoch }
    return coordinatorEpochFence(
      runtime,
      request,
      { clientKind, authenticatedCallerFingerprint: HOME },
      META
    )
  }
  return { db, send }
}

describe('coordinator epoch fence', () => {
  let directory: string | undefined
  const open: OrchestrationDb[] = []

  afterEach(() => {
    open.splice(0).forEach((db) => db.close())
    if (directory) {
      rmSync(directory, { recursive: true, force: true })
    }
  })

  it('refuses a lower term once a higher one was followed, also after the host restarts', () => {
    directory = mkdtempSync(join(tmpdir(), 'orca-coordinator-epoch-'))
    const dbPath = join(directory, 'orchestration.db')
    const host = hostProcess(dbPath)
    open.push(host.db)

    expect(host.send(undefined)).toBeNull()
    expect(host.send(2)).toBeNull()
    expect(host.send(3)).toBeNull()
    expect(host.send(3)).toBeNull()
    expect(host.send(2)).toMatchObject({
      ok: false,
      error: { code: 'coordinator_epoch_stale', data: { highestEpoch: 3, effectsApplied: false } }
    })
    expect(host.send(undefined)).toMatchObject({
      ok: false,
      error: { code: 'coordinator_epoch_stale' }
    })
    expect(host.send(0)).toMatchObject({ ok: false, error: { code: 'bad_request' } })
    expect(host.send(1, 'mobile')).toBeNull()

    host.db.close()
    open.pop()
    const restarted = hostProcess(dbPath)
    open.push(restarted.db)
    expect(restarted.send(undefined)).toMatchObject({
      ok: false,
      error: { code: 'coordinator_epoch_stale', data: { highestEpoch: 3 } }
    })
    expect(restarted.send(2)).toMatchObject({
      ok: false,
      error: { code: 'coordinator_epoch_stale', data: { highestEpoch: 3 } }
    })
    expect(restarted.send(4)).toBeNull()
    expect(restarted.send(3)).toMatchObject({
      ok: false,
      error: { code: 'coordinator_epoch_stale', data: { highestEpoch: 4 } }
    })
  })
})
