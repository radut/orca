import { defineFixture } from '../../../component-fixtures/component-fixture'
import { useAppStore } from '@/store/index'
import { setLocalRuntimeCapabilitiesForTests } from '@/runtime/hosts/capabilities/local-runtime-capabilities'
import { FLEET_HISTORY_RUNTIME_CAPABILITY } from '../../../../../shared/orchestration/fleet-dashboard/fleet-history-contract'
import { HostUsageStatusSegment } from './HostUsageStatusSegment'
import { setHostUsageSectionOpen } from './host-usage-fleet-expanded'
import {
  HOST_USAGE_FIXTURE_HISTORY,
  HOST_USAGE_FIXTURE_SNAPSHOT,
  HOST_USAGE_FIXTURE_STATUS
} from './host-usage-fixture-fleet'

type FixtureResources = Partial<(typeof HOST_USAGE_FIXTURE_STATUS)['hostResources']>

function setup(resources: FixtureResources = {}): void {
  setLocalRuntimeCapabilitiesForTests([FLEET_HISTORY_RUNTIME_CAPABILITY])
  for (const key of ['machines', 'pools', 'pool:ci-pool']) {
    setHostUsageSectionOpen(key, true)
  }
  const runtime: unknown = window.api.runtime
  Reflect.set(window.api, 'runtime', {
    ...(typeof runtime === 'object' ? runtime : {}),
    call: async ({ method }: { method: string }) => {
      switch (method) {
        case 'status.get':
          return {
            ok: true,
            result: {
              ...HOST_USAGE_FIXTURE_STATUS,
              hostResources: { ...HOST_USAGE_FIXTURE_STATUS.hostResources, ...resources }
            }
          }
        case 'orchestration.fleetSnapshot':
          return { ok: true, result: HOST_USAGE_FIXTURE_SNAPSHOT }
        case 'orchestration.fleetHistory':
          return { ok: true, result: HOST_USAGE_FIXTURE_HISTORY }
        default:
          return { ok: false, error: { code: 'method_not_found', message: method } }
      }
    }
  })
  useAppStore.setState((s) => ({
    settings: s.settings ? { ...s.settings, experimentalFleetDashboard: true } : s.settings
  }))
}

/** The segment alone in a status bar row, hovered so its tooltip shows the values. */
function segmentRow(resources: FixtureResources) {
  return defineFixture({
    width: 360,
    setup: () => setup(resources),
    render: () => (
      <div className="flex h-36 items-end">
        <div className="flex h-6 w-full items-center justify-end bg-shell-frame px-2 text-xs whitespace-nowrap">
          <HostUsageStatusSegment />
        </div>
      </div>
    ),
    interact: async (frame: HTMLElement) => {
      for (let i = 0; i < 60; i++) {
        const trigger = frame.querySelector<HTMLButtonElement>('button[data-host-usage-segment]')
        if (trigger) {
          for (const type of ['pointerenter', 'pointermove']) {
            trigger.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse' }))
          }
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 50))
      }
      await new Promise((resolve) => setTimeout(resolve, 1200))
    }
  })
}

export const segmentNormal = segmentRow({})
export const segmentHighCpu = segmentRow({ load1: 7 })
export const segmentLowDisk = segmentRow({ diskFreeMib: 9_000 })

export const hostUsagePopover = defineFixture({
  width: 360,
  setup: () => setup(),
  render: () => (
    <div className="flex h-[900px] items-end justify-end">
      <HostUsageStatusSegment />
    </div>
  ),
  interact: async (frame: HTMLElement) => {
    for (let i = 0; i < 60; i++) {
      const trigger = frame.querySelector<HTMLButtonElement>('button[data-host-usage-segment]')
      if (trigger) {
        trigger.click()
        break
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    for (let i = 0; i < 60; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50))
      const popover = document.querySelector('[data-slot="popover-content"]')
      if (popover?.querySelector('[data-host-usage-host] [data-fleet-activity]')) {
        break
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
})
