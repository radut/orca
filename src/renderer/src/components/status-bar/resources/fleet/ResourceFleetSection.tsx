import React, { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { formatMib } from '../../../../../../shared/orchestration/hosts/host-resources-contract'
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
import { fleetPickOption, hostUsageShort } from './resource-host-options'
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
  const usage = workerResources
    ? [
        hostUsageShort(t, workerResources),
        workerResources.diskFreeMib === null
          ? null
          : t('statusBar.hostUsage.diskShort', '{{value}} free', {
              value: formatMib(workerResources.diskFreeMib)
            })
      ]
        .filter((part) => part !== null)
        .join(' · ')
    : null
  const options = [
    { value: ALL_WORKERS, label: t('resourceManager.fleet.allWorkers', 'All workers') },
    ...picks.map((p) => fleetPickOption(t, p))
  ]
  return (
    <div className="shrink-0">
      <div className="px-1 pt-1">
        <div
          className={cn(RESOURCE_ROW_CLS, 'hover:bg-transparent')}
          data-resource-host={pick?.key ?? ALL_WORKERS}
        >
          <HostScopeSelect
            value={pick?.key ?? ALL_WORKERS}
            options={options}
            onValueChange={choose}
          />
          <span className="min-w-0 flex-1" />
          {usage && (
            <span className="min-w-0 truncate text-2xs tabular-nums text-muted-foreground">
              {usage}
            </span>
          )}
        </div>
      </div>
      <ResourceFleetUsage
        coordinatorLabel={fleet.ref.label ?? machine.shownLabel ?? ''}
        workers={fleetWorkerHosts(picks, fleet)}
        pick={pick}
      />
    </div>
  )
}
