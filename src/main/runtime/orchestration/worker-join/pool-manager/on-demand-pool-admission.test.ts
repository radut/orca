import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../../db/orchestration-db'
import type { JoinablePool } from '../../../../../shared/orchestration/worker-join/worker-join-contract'
import { WORKER_JOIN_ERROR_CODES as CODES } from '../../../../../shared/orchestration/worker-join/worker-join-methods'
import { mintJoinLink } from '../join-link-store'
import { insertJoinedWorker } from '../joined-worker-store'
import { onDemandJoin } from './on-demand-pool-admission'
import { POOL_MANAGER_LINK_LABEL } from './pool-manager-role'

const ENDPOINT = { addresses: ['10.0.0.5'], port: 6768, publicKeyB64: `${'A'.repeat(43)}=` }
const pool: JoinablePool = {
  name: 'p',
  maxMembers: 2,
  memberMaxWorkers: 1,
  accepts: ['light'],
  labels: {},
  trust: 'restricted',
  size: { cpu: 2, memoryMib: 4096, ephemeralMib: 0 },
  image: `registry.example.com/orca/worker@sha256:${'a'.repeat(64)}`,
  namespace: 'workers',
  storageClass: null,
  storageGib: 10,
  createdAt: '2026-12-01T00:00:00.000Z',
  mode: 'on-demand',
  onDemand: {
    minIdle: 0,
    maxPods: 2,
    maxSize: null,
    totalCpu: null,
    totalMemoryMib: null,
    idleTimeoutMinutes: 30
  }
}

let db: OrchestrationDb
afterEach(() => db.close())

function links() {
  const worker = mintJoinLink(db, { kind: 'pool', pool: 'p', trust: 'restricted' }, ENDPOINT)
  const manager = mintJoinLink(
    db,
    { kind: 'pool', pool: 'p', trust: 'none', label: POOL_MANAGER_LINK_LABEL },
    ENDPOINT
  )
  return { worker: worker.summary, manager: manager.summary }
}

function join(
  link: ReturnType<typeof links>['worker'],
  role?: 'pool-manager',
  name = `pod-${Math.random()}`
) {
  return onDemandJoin(
    db,
    pool,
    { link, role, installationId: `install-${Math.random()}`, name, pendingSeats: 0 },
    () => true
  )
}

describe('onDemandJoin', () => {
  it('admits the manager only through its own link, and no pod through it', () => {
    db = new OrchestrationDb(':memory:')
    const { worker, manager } = links()
    expect(join(worker, 'pool-manager')).toBe(CODES.linkInvalid)
    expect(join(manager)).toBe(CODES.linkInvalid)
    expect(join(manager, 'pool-manager')).toMatchObject({ accepts: [], maxWorkers: null })
    expect(join(worker)).toMatchObject({ maxWorkers: 1 })
  })

  it('caps connected pods at max pods plus restart slack', () => {
    db = new OrchestrationDb(':memory:')
    const { worker } = links()
    for (let i = 0; i < 4; i++) {
      insertJoinedWorker(db, {
        environmentId: `env-${i}`,
        tunnelId: `t-${i}`,
        name: `pod-${i}`,
        installationId: `i-${i}`,
        machineKey: `m-${i}`,
        pool: 'p',
        linkId: worker.id,
        credentialHash: 'h'
      })
    }
    expect(join(worker)).toBe(CODES.poolFull)
  })

  it('refuses a pod that names itself after another member (its volume and its row)', () => {
    db = new OrchestrationDb(':memory:')
    const { worker } = links()
    insertJoinedWorker(db, {
      environmentId: 'env-a',
      tunnelId: 't-a',
      name: 'rel-p-abc',
      installationId: 'i-a',
      machineKey: 'm-a',
      pool: 'p',
      linkId: worker.id,
      credentialHash: 'h'
    })
    expect(join(worker, undefined, 'rel-p-abc')).toBe(CODES.installationActive)
  })
})
