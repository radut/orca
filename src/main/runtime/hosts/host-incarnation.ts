import { readFileSync } from 'node:fs'
import { uptime } from 'node:os'

let cached: string | null | undefined

/** Changes when the machine or container restarts, not when Orca does: the terminal daemon and its
 *  agents survive an Orca restart but not this. Linux: kernel boot id plus PID 1's start time (a
 *  container's own init); elsewhere the boot time to the minute. */
export function readHostIncarnation(): string | null {
  if (cached !== undefined) {
    return cached
  }
  cached = process.platform === 'linux' ? linuxHostIncarnation() : bootTimeIncarnation()
  return cached
}

function linuxHostIncarnation(): string | null {
  try {
    const bootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
    const stat = readFileSync('/proc/1/stat', 'utf8')
    // Fields after the parenthesised command; starttime is field 22, the 20th after it.
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
    const initStart = fields[19]
    return bootId && initStart ? `${bootId}:${initStart}` : null
  } catch {
    return null
  }
}

function bootTimeIncarnation(): string | null {
  const bootMinute = Math.round((Date.now() - uptime() * 1000) / 60_000)
  return Number.isFinite(bootMinute) ? `boot:${bootMinute}` : null
}
