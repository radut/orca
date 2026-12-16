import React, { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { hostResourceLevels } from '../../../../../../shared/orchestration/fleet-dashboard/fleet-host-resource-history-contract'
import { HostResourceBars } from '../../../fleet/FleetHostMetricBars'
import { HostScopeSelect } from '../../../settings/host-scope/HostScopeSelect'
import { useWindowHostChoice } from '../../host-picker/use-window-host-choice'
import type { UsageMachineView } from '../../usage/use-usage-host-options'
import { RESOURCE_ROW_CLS } from '../popover/resource-usage-metrics'
import { ResourceFleetUsage } from './ResourceFleetUsage'
import {
  fleetCoordinatorHostId,
  fleetWorkerHosts,
  resourceFleetPicks
} from './resource-fleet-picks'
import { fleetPickOption } from './resource-host-options'
import { useResourceFleets } from './use-resource-fleets'

const ALL_WORKERS = 'all'

/** When the shown machine coordinates a fleet: its VMs, pools and pods, and the picked one's usage. */
export function ResourceFleetSection({
  open,
  machine
}: {
  open: boolean
  machine: UsageMachineView
}): React.JSX.Element | null {
  const t = useTranslate()
  const fleets = useResourceFleets(open)
  const fleet = fleets.find((f) => fleetCoordinatorHostId(f) === machine.shownHostId) ?? null
  const picks = useMemo(() => (fleet ? resourceFleetPicks([fleet]) : []), [fleet])
  const [choice, choose] = useWindowHostChoice('orca.statusBar.resources.fleetPick')
  if (!fleet) {
    return null
  }
  const pick = picks.find((p) => p.key === choice) ?? null
  const workerResources = pick?.kind === 'worker' ? (pick.host.facts?.resources ?? null) : null
  const options = [
    { value: ALL_WORKERS, label: t('resourceManager.fleet.allWorkers', 'All workers') },
    ...picks.map((p) => fleetPickOption(t, p))
  ]
  return (
    <div className="shrink-0">
      <div className="px-1 pt-1">
        <div data-resource-host={pick?.key ?? ALL_WORKERS}>
          <div className={cn(RESOURCE_ROW_CLS, 'hover:bg-transparent')}>
            <HostScopeSelect
              value={pick?.key ?? ALL_WORKERS}
              options={options}
              onValueChange={choose}
            />
          </div>
          {workerResources ? (
            <div className="px-2 pb-1.5" data-resource-host-bars="">
              <HostResourceBars levels={hostResourceLevels(workerResources)} />
            </div>
          ) : null}
        </div>
      </div>
      <ResourceFleetUsage
        fleet={fleet}
        fleetLabel={fleet.ref.label ?? machine.shownLabel ?? ''}
        workers={fleetWorkerHosts(picks, fleet)}
        pick={pick}
      />
    </div>
  )
}
