import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { K8sApiError, type K8sCall, type K8sRequest } from './k8s-in-cluster-client'
import { syncPoolManager } from './pool-manager-sync'

type Obj = {
  kind?: string
  metadata: { name: string; labels?: Record<string, string>; [key: string]: unknown }
  spec?: { containers: { resources?: unknown }[]; volumes?: unknown[] }
  [key: string]: unknown
}

function bodyOf(body: unknown): Obj {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the manager only sends manifests it built, each with metadata.name
  return body as Obj
}

/** A namespace's pods and claims, enough of the API for the manager. */
function fakeK8s(seed: Obj[] = []) {
  const objects = new Map<string, Obj>(seed.map((o) => [`${o.kind}/${o.metadata.name}`, o]))
  const calls: K8sRequest[] = []
  const call: K8sCall = async (req) => {
    calls.push(req)
    const m = req.path.match(
      /^\/api\/v1\/namespaces\/ns\/(pods|persistentvolumeclaims)(?:\/([^?]+))?(?:\?labelSelector=(.*))?$/
    )
    if (!m) {
      throw new K8sApiError(404, 'NotFound', req.path)
    }
    const kind = m[1] === 'pods' ? 'Pod' : 'PersistentVolumeClaim'
    const key = `${kind}/${m[2]}`
    if (req.method === 'POST') {
      const body = bodyOf(req.body)
      const k = `${kind}/${body.metadata.name}`
      if (objects.has(k)) {
        throw new K8sApiError(409, 'AlreadyExists', k)
      }
      objects.set(k, {
        ...body,
        metadata: { ...body.metadata, creationTimestamp: '2026-01-01T00:00:00Z' },
        status: { phase: 'Pending' }
      })
      return objects.get(k)
    }
    if (!m[2]) {
      const terms = decodeURIComponent(m[3] ?? '')
        .split(',')
        .map((t) => t.split('='))
      return {
        items: [...objects.values()].filter(
          (o) => o.kind === kind && terms.every(([l, v]) => o.metadata.labels?.[l] === v)
        )
      }
    }
    const found = objects.get(key)
    if (!found) {
      throw new K8sApiError(404, 'NotFound', key)
    }
    if (req.method === 'DELETE') {
      objects.delete(key)
    } else if (req.method === 'PATCH') {
      Object.assign(found.metadata.labels ?? {}, bodyOf(req.body).metadata.labels)
    }
    return found
  }
  return { call, objects, calls }
}

function managerEnv(persistence: boolean): NodeJS.ProcessEnv {
  const dir = mkdtempSync(join(tmpdir(), 'pool-manager-'))
  const template = join(dir, 'worker-pod.yaml')
  writeFileSync(
    template,
    'metadata:\n  labels:\n    app: orca\nspec:\n  containers:\n    - name: orca\n      image: r@sha256:00\n  volumes:\n    - name: join\n      secret:\n        secretName: p-join\n'
  )
  return {
    ORCA_POOL_MANAGER: '1',
    ORCA_POOL_NAME: 'p',
    ORCA_POOL_NAMESPACE: 'ns',
    ORCA_POOL_POD_PREFIX: 'rel-p',
    ORCA_POOL_WORKER_TEMPLATE: template,
    ORCA_POOL_CHART_VALUES: JSON.stringify({ persistence, storageGib: 10, image: 'r@sha256:00' })
  }
}

const SIZE = { cpu: 2, memoryMib: 4096, ephemeralMib: 10240 }
const foreignPod = {
  kind: 'Pod',
  metadata: { name: 'db-0', labels: { app: 'db' } },
  status: { phase: 'Running' }
}

describe('syncPoolManager', () => {
  it('makes a sized worker pod with its own volume and reports it', async () => {
    const k8s = fakeK8s()
    const result = await syncPoolManager(
      { pool: 'p', create: [{ size: SIZE, demand: 'k1', volume: 'new' }], delete: [], mark: [] },
      { env: managerEnv(true), k8s: k8s.call }
    )
    expect(result.errors).toEqual([])
    expect(result.pods).toHaveLength(1)
    const [pod] = result.pods
    expect(pod).toMatchObject({
      phase: 'starting',
      size: SIZE,
      demand: 'k1',
      volume: pod.name,
      used: false
    })
    expect(result.volumes).toEqual([pod.name])
    const manifest = k8s.objects.get(`Pod/${pod.name}`)!
    expect(manifest.spec?.containers[0].resources).toEqual({
      requests: { cpu: '2', memory: '4096Mi', 'ephemeral-storage': '10240Mi' },
      limits: { memory: '4096Mi', 'ephemeral-storage': '10240Mi' }
    })
    expect(manifest.spec?.volumes).toContainEqual({
      name: 'home',
      persistentVolumeClaim: { claimName: pod.name }
    })
    expect(manifest.spec?.volumes).toContainEqual({
      name: 'join',
      secret: { secretName: 'p-join' }
    })
  })

  it('never deletes, labels or mounts what is not its pool’s', async () => {
    const k8s = fakeK8s([
      foreignPod,
      { kind: 'PersistentVolumeClaim', metadata: { name: 'db-data', labels: {} } }
    ])
    const result = await syncPoolManager(
      {
        pool: 'p',
        create: [{ size: SIZE, demand: null, volume: 'db-data' }],
        delete: ['db-0'],
        mark: [{ name: 'db-0', used: true }],
        deleteVolumes: ['db-data']
      },
      { env: managerEnv(true), k8s: k8s.call }
    )
    expect(result.errors).toHaveLength(4)
    expect(k8s.objects.has('Pod/db-0')).toBe(true)
    expect(k8s.objects.get('Pod/db-0')!.metadata.labels).toEqual({ app: 'db' })
    expect(k8s.objects.has('PersistentVolumeClaim/db-data')).toBe(true)
    expect(k8s.calls.some((c) => c.method === 'POST' && c.path.endsWith('/pods'))).toBe(false)
  })

  it('refuses when this Orca is not the pool’s manager', async () => {
    await expect(
      syncPoolManager(
        { pool: 'p', create: [], delete: [], mark: [] },
        { env: {}, k8s: fakeK8s().call }
      )
    ).rejects.toThrow(/not a pool manager/)
  })
})
