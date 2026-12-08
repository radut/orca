import React, { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  canonicalExecutionHostId,
  getCurrentLocalPlatform,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import {
  formatHostRamShort,
  hostCpuLoadPercent
} from '../../../../../../shared/orchestration/hosts/host-usage-numbers'
import { usageHostTarget } from '../../host-usage/host-usage-active-host'
import { useHostUsage } from '../../host-usage/use-host-usage'
import { HostScopeSelect } from '../../../settings/host-scope/HostScopeSelect'
import type { ResourceHostGroup } from '../workspace-attribution/resource-host-groups'
import { RESOURCE_ROW_CLS } from './resource-usage-metrics'

/** The host picker above the Resources list, the same one Settings and Fleet use, with the CPU and
 *  memory the status bar reads for the picked host. */
export function ResourceHostPickerRow({
  groups,
  selectedHostId,
  onChoose
}: {
  groups: readonly ResourceHostGroup[]
  selectedHostId: ExecutionHostId
  onChoose: (hostId: ExecutionHostId) => void
}): React.JSX.Element {
  const t = useTranslate()
  // SSH hosts have no status route, so they show their name only.
  const target = useMemo(() => usageHostTarget(selectedHostId), [selectedHostId])
  const contactKey = useAppStore((s) => {
    const status =
      target?.kind === 'environment'
        ? s.runtimeStatusByEnvironmentId.get(target.environmentId)
        : undefined
    return `${status?.connectionGeneration ?? 0}:${status?.hostContactEpoch ?? 0}`
  })
  const reading = useHostUsage(target, contactKey)
  const localLabel =
    getCurrentLocalPlatform() === 'darwin'
      ? t('resourceManager.host.thisMac', 'This Mac')
      : t('statusBar.hostUsage.thisComputer', 'This computer')
  const options = groups.map((group) => ({
    value: group.hostId,
    label: group.hostId === LOCAL_EXECUTION_HOST_ID ? localLabel : group.label,
    keywords: [group.hostId]
  }))
  const cpu = reading ? hostCpuLoadPercent(reading.resources) : null
  const usage = reading
    ? [
        cpu === null ? null : t('statusBar.hostUsage.cpuShort', 'CPU {{value}}%', { value: cpu }),
        formatHostRamShort(reading.resources)
      ]
        .filter((part) => part !== null)
        .join(' · ')
    : null
  return (
    <div
      className={cn(RESOURCE_ROW_CLS, 'hover:bg-transparent')}
      data-resource-host={selectedHostId}
    >
      <HostScopeSelect
        value={selectedHostId}
        options={options}
        onValueChange={(value) =>
          onChoose(canonicalExecutionHostId(value) ?? LOCAL_EXECUTION_HOST_ID)
        }
      />
      <span className="min-w-0 flex-1" />
      {usage && (
        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{usage}</span>
      )}
    </div>
  )
}
