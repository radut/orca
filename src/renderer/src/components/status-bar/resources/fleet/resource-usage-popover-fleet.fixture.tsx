import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import { useAppStore } from '@/store/index'
import { ResourceUsageStatusSegment } from '../ResourceUsageStatusSegment'
import type {
  MemorySnapshot,
  WorktreeMemory
} from '../../../../../../shared/diagnostics/process-stats-types'
import { setLocalRuntimeCapabilitiesForTests } from '@/runtime/hosts/capabilities/local-runtime-capabilities'
import { FLEET_HISTORY_RUNTIME_CAPABILITY } from '../../../../../../shared/orchestration/fleet-dashboard/fleet-history-contract'
import {
  HOST_USAGE_FIXTURE_HISTORY,
  HOST_USAGE_FIXTURE_SNAPSHOT,
  HOST_USAGE_FIXTURE_STATUS
} from '../../host-usage/host-usage-fixture-fleet'

// Made-up fleet: this computer coordinates two build boxes and a pool of two pods.
const GiB = 1024 * 1024 * 1024
const MiB = 1024 * 1024

const LOCAL_SNAPSHOT: MemorySnapshot = {
  host: {
    totalMemory: 36 * GiB,
    freeMemory: 8 * GiB,
    availableMemory: 14 * GiB,
    availableMemorySource: 'free-memory',
    usedMemory: 22 * GiB,
    memoryUsagePercent: 61,
    cpuCoreCount: 14,
    loadAverage1m: 2.1
  },
  processMemoryMetric: 'footprint',
  collectedAt: 1,
  app: {
    cpu: 3.1,
    memory: Math.round(1.2 * GiB),
    main: { cpu: 1, memory: 300 * MiB },
    renderer: { cpu: 2, memory: 700 * MiB },
    other: { cpu: 0.1, memory: Math.round(0.2 * GiB) },
    history: []
  },
  agentProcesses: { cpu: 0, memory: 0 },
  worktrees: [],
  totalCpu: 3.1,
  totalMemory: Math.round(1.2 * GiB)
}

function worktree(repoName: string, name: string, mb: number, terminals: number): WorktreeMemory {
  return {
    worktreeId: `${repoName}::/work/${name}`,
    worktreeName: name,
    repoId: repoName,
    repoName,
    cpu: terminals * 4.5,
    memory: Math.round(mb * MiB),
    sessions: Array.from({ length: terminals }, (_, i) => ({
      sessionId: `${name}-term-${i}`,
      paneKey: null,
      pid: 4000 + i,
      cpu: 4.5,
      memory: Math.round((mb / terminals) * MiB)
    })),
    history: []
  }
}

function stubFleet(pick: string | null): () => void {
  return () => {
    setLocalRuntimeCapabilitiesForTests([FLEET_HISTORY_RUNTIME_CAPABILITY])
    window.api.memory.getSnapshot = async () => LOCAL_SNAPSHOT
    window.api.pty.listSessions = async () => []
    const runtime: unknown = window.api.runtime
    Reflect.set(window.api, 'runtime', {
      ...(typeof runtime === 'object' ? runtime : {}),
      call: async ({ method }: { method: string }) => {
        if (method === 'status.get') {
          return { ok: true, result: HOST_USAGE_FIXTURE_STATUS }
        }
        if (method === 'orchestration.fleetSnapshot') {
          return { ok: true, result: HOST_USAGE_FIXTURE_SNAPSHOT }
        }
        if (method === 'orchestration.fleetHistory') {
          return { ok: true, result: HOST_USAGE_FIXTURE_HISTORY }
        }
        return { ok: false, error: { code: 'method_not_found', message: method } }
      }
    })
    useAppStore.setState((s) => ({
      settings: s.settings ? { ...s.settings, experimentalFleetDashboard: true } : s.settings
    }))
    if (pick) {
      window.sessionStorage.setItem('orca.statusBar.resources.fleetPick', pick)
    } else {
      window.sessionStorage.removeItem('orca.statusBar.resources.fleetPick')
    }
  }
}

const fleetFixture = {
  width: 412,
  store: { workspaceSessionReady: true, memorySnapshot: LOCAL_SNAPSHOT },
  render: () => (
    <div className="flex h-[640px] items-end justify-end">
      <ResourceUsageStatusSegment />
    </div>
  ),
  interact: async (frame: HTMLElement) => {
    frame.querySelector<HTMLButtonElement>('button[data-resource-manager-trigger]')?.click()
    for (let i = 0; i < 60; i++) {
      await new Promise(requestAnimationFrame)
      const popover = document.querySelector<HTMLElement>('[data-slot="popover-content"]')
      if (popover?.querySelector('[data-resource-host]')) {
        popover.style.width = '380px'
        popover.style.maxHeight = '600px'
        break
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 600))
  }
}

export const fleetCoordinator380 = defineFixture({ ...fleetFixture, setup: stubFleet(null) })
export const fleetWorker380 = defineFixture({
  ...fleetFixture,
  setup: stubFleet('fleet:local/build-box-1')
})
export const fleetPool380 = defineFixture({
  ...fleetFixture,
  setup: stubFleet('fleet:local/pool/ci-pool')
})
export const fleetPod380 = defineFixture({
  ...fleetFixture,
  setup: stubFleet('fleet:local/ci-pool-0')
})

export const fleetPickerOpen380 = defineFixture({
  ...fleetFixture,
  setup: stubFleet(null),
  interact: async (frame: HTMLElement) => {
    await fleetFixture.interact(frame)
    document
      .querySelector<HTMLButtonElement>('[data-resource-host] button[role="combobox"]')
      ?.click()
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})

async function openRowMenu(frame: HTMLElement, rowSelector: string): Promise<void> {
  await fleetFixture.interact(frame)
  const row = document.querySelector<HTMLElement>(`[data-slot="popover-content"] ${rowSelector}`)
  const rect = row?.getBoundingClientRect()
  row?.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      button: 2,
      clientX: (rect?.left ?? 0) + 40,
      clientY: rect?.bottom ?? 0
    })
  )
  await new Promise((resolve) => setTimeout(resolve, 300))
}

const LOCAL_WORKSPACE = worktree('billing-api', 'retry-webhooks', 1800, 2)

export const localTerminalMenu380 = defineFixture({
  ...fleetFixture,
  store: {
    workspaceSessionReady: true,
    memorySnapshot: { ...LOCAL_SNAPSHOT, worktrees: [LOCAL_WORKSPACE] },
    repos: [
      {
        id: 'billing-api',
        path: '/work/billing-api',
        displayName: 'billing-api',
        badgeColor: '#3b82f6',
        addedAt: 0
      }
    ],
    worktreesByRepo: {
      'billing-api': [
        makeWorktree({
          id: LOCAL_WORKSPACE.worktreeId,
          repoId: 'billing-api',
          path: '/work/retry-webhooks',
          displayName: 'retry-webhooks'
        })
      ]
    },
    tabsByWorktree: {
      [LOCAL_WORKSPACE.worktreeId]: [
        makeTab({ id: 'tab-0', worktreeId: LOCAL_WORKSPACE.worktreeId, title: 'pnpm dev' })
      ]
    },
    ptyIdsByTabId: { 'tab-0': LOCAL_WORKSPACE.sessions.map((session) => session.sessionId) }
  },
  setup: () => {
    stubFleet('local')()
    window.api.memory.getSnapshot = async () => ({
      ...LOCAL_SNAPSHOT,
      worktrees: [LOCAL_WORKSPACE]
    })
  },
  interact: (frame: HTMLElement) => openRowMenu(frame, '[data-worktree-id]')
})
