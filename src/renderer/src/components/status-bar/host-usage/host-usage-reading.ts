import { parseHostResources } from '../../../../../shared/orchestration/hosts/host-resources-parse'
import type { HostResources } from '../../../../../shared/orchestration/hosts/host-resources-contract'

/** What the status bar shows for one host: the capacity its full status.get reports. */
export type HostUsageReading = {
  machineName: string | null
  resources: HostResources
}

/** Null for a host that reports no capacity (older or non-fleet servers): the segment hides. */
export function readHostUsage(status: unknown): HostUsageReading | null {
  if (typeof status !== 'object' || status === null) {
    return null
  }
  const record: Record<string, unknown> = { ...status }
  const resources = parseHostResources(record.hostResources)
  if (!resources) {
    return null
  }
  const name = record.machineName
  return { machineName: typeof name === 'string' && name.length > 0 ? name : null, resources }
}

/** One-minute load per CPU as a percent; null where the OS reports no load average (Windows). */
export function hostCpuLoadPercent(resources: HostResources): number | null {
  if (resources.load1 === null || resources.cpuCount <= 0) {
    return null
  }
  return Math.round((resources.load1 / resources.cpuCount) * 100)
}

export function hostRamUsedMib(resources: HostResources): number {
  return Math.max(0, resources.ramTotalMib - resources.ramAvailableMib)
}

/** "9.1/16 GiB", "1.2/3.8 GiB": short enough for the status bar; small totals keep a decimal. */
export function formatHostRamShort(resources: HostResources): string {
  const used = (hostRamUsedMib(resources) / 1024).toFixed(1)
  const totalGib = resources.ramTotalMib / 1024
  const total = totalGib < 10 ? totalGib.toFixed(1) : String(Math.round(totalGib))
  return `${used}/${total} GiB`
}
