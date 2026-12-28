import type { HostResources } from './host-resources-contract'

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

/** Used and total RAM in GiB, e.g. "9.1" and "16"; small totals keep a decimal. */
export function hostRamGib(resources: HostResources): { used: string; total: string } {
  const totalGib = resources.ramTotalMib / 1024
  return {
    used: (hostRamUsedMib(resources) / 1024).toFixed(1),
    total: totalGib < 10 ? totalGib.toFixed(1) : String(Math.round(totalGib))
  }
}

/** "9.1/16 GiB", "1.2/3.8 GiB": short enough for a status line. */
export function formatHostRamShort(resources: HostResources): string {
  const { used, total } = hostRamGib(resources)
  return `${used}/${total} GiB`
}
