import { describe, expect, it } from 'vitest'
import {
  adviseStart,
  estimateWeight,
  type AdviceHost,
  type AdvicePool
} from './heavy-work-placement'

const heavy = estimateWeight({ spec: 'Run pnpm check:changed', history: [] })

function host(name: string, extra: Partial<AdviceHost> = {}): AdviceHost {
  return {
    environmentId: name,
    name,
    pool: null,
    refusal: null,
    freeRamMib: 8192,
    heavyRuns: 0,
    fullChecks: 0,
    ...extra
  }
}

const coordinator = host('local', { freeRamMib: 32768 })
const advise = (hosts: AdviceHost[], pools: AdvicePool[] = []) =>
  adviseStart({ on: undefined, estimate: heavy, needsRamMib: 4096, hosts, pools })

describe('adviseStart', () => {
  it('runs an explicit --on as named, even heavy work with a fitting worker host', () => {
    const advice = adviseStart({
      on: 'local',
      estimate: heavy,
      needsRamMib: 4096,
      hosts: [coordinator, host('vm-a')],
      pools: []
    })
    expect(advice.kind).toBe('as-asked')
  })

  it('never picks the coordinator while a worker host fits, and prefers a VM to a roomier pool pod', () => {
    const advice = advise([
      coordinator,
      host('pod-1', { pool: 'k8s', freeRamMib: 16384 }),
      host('vm-a', { freeRamMib: 6144 })
    ])
    expect(advice).toMatchObject({ kind: 'host', environmentId: 'vm-a' })
  })

  it('takes a fitting pool pod when no VM fits, and keeps a second full check off a busy VM', () => {
    const advice = advise([
      host('vm-a', { heavyRuns: 1, fullChecks: 1 }),
      host('pod-1', { pool: 'k8s' })
    ])
    expect(advice).toMatchObject({ kind: 'host', environmentId: 'pod-1' })
  })

  it('grows a larger pool pod rather than using a small one', () => {
    const advice = advise(
      [coordinator, host('pod-1', { pool: 'k8s', refusal: 'is smaller than the heavy pod size' })],
      [{ name: 'k8s', takesHeavy: true, maxPodRamMib: 16384 }]
    )
    expect(advice).toMatchObject({ kind: 'grow-pool', pool: 'k8s', ramMib: 4096 })
  })

  it('needs a decision when worker hosts exist but none fits and no pool can grow', () => {
    const advice = advise(
      [coordinator, host('vm-a', { refusal: 'has 1.0 GiB free' })],
      [{ name: 'k8s', takesHeavy: true, maxPodRamMib: 2048 }]
    )
    expect(advice.kind).toBe('needs-decision')
  })
})
