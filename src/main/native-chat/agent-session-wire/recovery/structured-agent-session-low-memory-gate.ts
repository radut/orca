import { collectHostMemory } from '../../../memory/host-memory'
import type { HostMemory } from '../../../../shared/diagnostics/process-stats-types'

const MIB = 1024 * 1024
/** Memory must stay above the limit this long before a held message goes, so it never flaps. */
export const LOW_MEMORY_RECOVERED_MS = 60_000
/** A reading older than this neither holds new work nor releases held work. */
const LOW_MEMORY_READING_MAX_AGE_MS = 60_000
/** No usable reading for this long: the host cannot tell, so held messages go. */
const LOW_MEMORY_UNREADABLE_RELEASE_MS = 10 * 60_000

export type LowMemoryGateDeps = {
  /** This host's limit in MiB; 0 when the setting is off. */
  limitMib: () => number
  now: () => number
  read?: () => Promise<Pick<HostMemory, 'availableMemory' | 'availableMemorySource'>>
  platform?: NodeJS.Platform
}

export type LowMemoryGate = {
  /** Reads memory now, when the setting is on. */
  sample: () => Promise<void>
  /** New work that would start or wake an agent waits. */
  holdsNewWork: () => boolean
  /** Held messages may go: the setting is off, memory stayed recovered, or it long cannot be read. */
  releasesHeld: () => boolean
}

/** Available memory as the OS counts it (cache excluded); null where only "free" memory is known. */
function reliableAvailableBytes(
  memory: Pick<HostMemory, 'availableMemory' | 'availableMemorySource'>,
  platform: NodeJS.Platform
): number | null {
  // Windows reports available physical memory as free memory, so it counts there.
  return memory.availableMemorySource !== 'free-memory' || platform === 'win32'
    ? memory.availableMemory
    : null
}

export function createLowMemoryGate(deps: LowMemoryGateDeps): LowMemoryGate {
  const read = deps.read ?? collectHostMemory
  const platform = deps.platform ?? process.platform
  let low = false
  let readAt = 0
  let recoveredSince: number | null = null
  // Since when no usable reading came: the setting turned on, or readings stopped being usable.
  let unreadableSince: number | null = null
  const fresh = () => deps.now() - readAt <= LOW_MEMORY_READING_MAX_AGE_MS
  return {
    async sample() {
      const limit = deps.limitMib()
      if (limit <= 0) {
        low = false
        readAt = 0
        recoveredSince = null
        unreadableSince = null
        return
      }
      const available = reliableAvailableBytes(await read(), platform)
      const now = deps.now()
      // An unusable reading (a timed-out macOS probe) tells nothing: keep the last state.
      if (available === null) {
        unreadableSince ??= now
        return
      }
      readAt = now
      unreadableSince = null
      if (available < limit * MIB) {
        low = true
        recoveredSince = null
        return
      }
      low = false
      recoveredSince ??= now
    },
    holdsNewWork: () => deps.limitMib() > 0 && low && fresh(),
    releasesHeld: () => {
      const now = deps.now()
      if (deps.limitMib() <= 0) {
        return true
      }
      // Memory that cannot be read for long holds nothing, held messages included.
      if (unreadableSince !== null && now - unreadableSince >= LOW_MEMORY_UNREADABLE_RELEASE_MS) {
        return true
      }
      return (
        fresh() &&
        !low &&
        recoveredSince !== null &&
        now - recoveredSince >= LOW_MEMORY_RECOVERED_MS
      )
    }
  }
}

const gates = new WeakMap<object, LowMemoryGate>()

/** One gate per host, shared by send admission and the release sweep. */
export function lowMemoryGateFor(host: object, deps: () => LowMemoryGateDeps): LowMemoryGate {
  let gate = gates.get(host)
  if (!gate) {
    gate = createLowMemoryGate(deps())
    gates.set(host, gate)
  }
  return gate
}

/** The gate for a host's chats, read off its deps; the setting is read live on every use. */
export function hostLowMemoryGate(context: {
  deps: { idleSweep?: { lowMemoryHoldMib?: () => number } }
  now: () => number
}): LowMemoryGate {
  return lowMemoryGateFor(context.deps, () => ({
    limitMib: () => context.deps.idleSweep?.lowMemoryHoldMib?.() ?? 0,
    now: () => context.now()
  }))
}
