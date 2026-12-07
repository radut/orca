import React, { useMemo } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { getCurrentLocalPlatform } from '../../../../../../shared/execution-host/execution-host'
import {
  formatHostRamShort,
  hostCpuLoadPercent
} from '../../../../../../shared/orchestration/hosts/host-usage-numbers'
import { usageHostTarget } from '../../host-usage/host-usage-active-host'
import { useHostUsage } from '../../host-usage/use-host-usage'
import type { ResourceHostGroup } from '../workspace-attribution/resource-host-groups'
import { RESOURCE_ROW_CLS, ResourceRowLead } from './resource-usage-metrics'

/** A host's row in the Resources list: its name, then the CPU and memory the status bar reads for it. */
export function ResourceHostHeader({
  group,
  collapsed,
  onToggle
}: {
  group: ResourceHostGroup
  collapsed: boolean
  onToggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  // SSH hosts have no status route, so they show their name only.
  const target = useMemo(() => usageHostTarget(group.hostId), [group.hostId])
  const contactKey = useAppStore((s) => {
    const status =
      target?.kind === 'environment'
        ? s.runtimeStatusByEnvironmentId.get(target.environmentId)
        : undefined
    return `${status?.connectionGeneration ?? 0}:${status?.hostContactEpoch ?? 0}`
  })
  const reading = useHostUsage(target, contactKey)
  const isLocal = target?.kind === 'local'
  const label = isLocal
    ? getCurrentLocalPlatform() === 'darwin'
      ? t('resourceManager.host.thisMac', 'This Mac')
      : t('statusBar.hostUsage.thisComputer', 'This computer')
    : group.label
  const detail = isLocal ? reading?.machineName : null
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
      className={cn(RESOURCE_ROW_CLS, 'cursor-pointer')}
      onClick={onToggle}
      title={detail ? `${label} · ${detail}` : label}
      data-resource-host={group.hostId}
    >
      <ResourceRowLead
        level={0}
        icon={
          <button
            type="button"
            className="-m-1 flex p-1"
            aria-expanded={!collapsed}
            aria-label={
              collapsed
                ? t('resourceManager.host.expand', 'Expand {{host}}', { host: label })
                : t('resourceManager.host.collapse', 'Collapse {{host}}', { host: label })
            }
          >
            {collapsed ? <ChevronRight className="size-3" /> : <ChevronDown className="size-3" />}
          </button>
        }
      >
        <span className="min-w-0 truncate font-semibold">{label}</span>
        {detail && <span className="min-w-0 truncate text-muted-foreground">{detail}</span>}
      </ResourceRowLead>
      {usage && (
        <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{usage}</span>
      )}
    </div>
  )
}
