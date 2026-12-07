import { formatMib } from '../hosts/host-resources-contract'
import type { FleetHost } from './fleet-dashboard-contract'
import type { FleetTranslate } from './fleet-dashboard-text'

/** A host's room in one line: free RAM, load on CPUs, free disk; null before it reported any. */
export function fleetResourceLine(t: FleetTranslate, host: FleetHost): string | null {
  const res = host.facts?.resources ?? null
  if (!res) {
    return null
  }
  const parts = [
    t('fleet.host.freeOf', '{{free}} free of {{total}}', {
      free: formatMib(res.ramAvailableMib),
      total: formatMib(res.ramTotalMib)
    }),
    t('fleet.host.cpuText', 'load {{load}} on {{cpus}} CPUs', {
      load: res.load1?.toFixed(1) ?? t('fleet.notAvailable', 'not available'),
      cpus: res.cpuCount
    })
  ]
  if (res.diskFreeMib !== null) {
    parts.push(t('fleet.tree.diskFree', '{{free}} disk free', { free: formatMib(res.diskFreeMib) }))
  }
  return parts.join(' · ')
}

/** Workers running there, against its cap when one is set. */
export function fleetWorkersText(t: FleetTranslate, host: FleetHost): string {
  return host.maxWorkers !== null
    ? t('fleet.tree.workersOf', '{{n}} of {{max}} workers', { n: host.load, max: host.maxWorkers })
    : t('fleet.tree.workers', '{{n}} workers', { n: host.load })
}
