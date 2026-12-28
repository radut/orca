import { Boxes } from 'lucide-react'
import { cn } from '@/lib/class-names'
import type { Translate } from '@/i18n/use-translate'
import type { SettingsSearchableSelectOption } from '../../../settings/form-controls/SettingsSearchableSelect'
import type { HostResources } from '../../../../../../shared/orchestration/hosts/host-resources-contract'
import {
  formatHostRamShort,
  hostCpuLoadPercent
} from '../../../../../../shared/orchestration/hosts/host-usage-numbers'
import { FLEET_STATE_DOT } from '../../../fleet/FleetWorkerRow'
import type { ResourceFleetPick } from './resource-fleet-picks'

/** "CPU 34% · 9.1/16 GiB", as the fleet row shows the picked worker. */
export function hostUsageShort(t: Translate, res: HostResources): string {
  const cpu = hostCpuLoadPercent(res)
  return [
    cpu === null ? null : t('statusBar.hostUsage.cpuShort', 'CPU {{value}}%', { value: cpu }),
    formatHostRamShort(res)
  ]
    .filter((part) => part !== null)
    .join(' · ')
}

/** A worker or pool in the fleet section's picker; pool members sit indented under their pool. */
export function fleetPickOption(
  t: Translate,
  pick: ResourceFleetPick
): SettingsSearchableSelectOption {
  const coordinator = pick.fleet.ref.label ?? ''
  if (pick.kind === 'pool') {
    return {
      value: pick.key,
      label: t('fleet.pool.title', 'Pool {{name}}', { name: pick.name }),
      keywords: [pick.name, coordinator],
      icon: <Boxes className="ml-2 size-3 shrink-0 text-muted-foreground" aria-hidden />
    }
  }
  const res = pick.host.facts?.resources ?? null
  return {
    value: pick.key,
    label: pick.host.name,
    keywords: [
      pick.host.name,
      pick.host.environmentId,
      coordinator,
      ...(pick.pool ? [pick.pool] : [])
    ],
    icon: (
      <span
        className={cn(
          'size-1.5 shrink-0 rounded-full',
          pick.pool ? 'ml-5' : 'ml-2',
          FLEET_STATE_DOT[pick.host.leaseState ?? ''] ?? 'bg-muted-foreground/50'
        )}
        aria-hidden
      />
    ),
    ...(res ? { detail: hostUsageShort(t, res) } : {})
  }
}
