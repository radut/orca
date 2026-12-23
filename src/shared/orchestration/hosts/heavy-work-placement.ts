import { COORDINATOR_HOST_ID, type WorkWeight } from './host-registry-contract'
import { formatMib } from './host-resources-contract'

/** Kinds of work a spec names, heaviest first: the first match is the kind history is kept under. */
const HEAVY_KINDS: readonly { kind: string; label: string; pattern: RegExp }[] = [
  { kind: 'full-check', label: 'full check', pattern: /check:changed|\bfull check|pnpm check\b/i },
  {
    kind: 'typecheck',
    label: 'typecheck',
    pattern: /\btype-?check|\btc:(?:node|web|cli)\b|\btsc\b/i
  },
  {
    kind: 'mobile',
    label: 'mobile/native toolchain',
    pattern: /\b(?:mobile|android|ios|xcode|gradle|expo|react-native)\b/i
  },
  {
    kind: 'build',
    label: 'build',
    pattern: /\b(?:build|rebuild|compile|package the app|electron-builder)\b/i
  },
  {
    kind: 'tests',
    label: 'test suite',
    pattern: /\b(?:test suite|e2e|vitest|playwright|pnpm test|run (?:all |the )?tests)\b/i
  },
  {
    kind: 'merge',
    label: 'large merge',
    pattern: /\b(?:merge (?:upstream|main|origin)|large merge|big merge|rebase)\b/i
  }
]

/** One finished run of a kind: how long it ran and the peaks of its worker's processes. */
export type WeightRun = { minutes: number; peakRamMib: number; peakCpu: number }

/** Finished runs of a kind it takes before history outweighs the presumption. */
export const WEIGHT_HISTORY_MIN_RUNS = 3
/** A run this long, this large or this busy is heavy (median of the recent runs). */
const HEAVY_MINUTES = 15
const HEAVY_RAM_MIB = 3072
const HEAVY_CPU = 2

export type WeightEstimate = {
  weight: WorkWeight
  /** The history key's kind: the spec's heaviest match, else `other`. */
  kind: string
  source: 'explicit' | 'history' | 'presumption'
  /** Why, in one line, e.g. "heavy: full check took 25 min / 5.0 GiB (median of last 3 runs)". */
  why: string
  /** What the work is expected to use, from history when it has enough runs. */
  ramMib: number | null
}

/** The spec's work kind and its label; `other` (light) when nothing heavy is named. */
export function presumedKind(spec: string): { kind: string; label: string | null } {
  const hit = HEAVY_KINDS.find((k) => k.pattern.test(spec))
  return hit ? { kind: hit.kind, label: hit.label } : { kind: 'other', label: null }
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
}

/**
 * Light or heavy: an explicit --weight wins, then what this repo's earlier runs of the same kind
 * cost (median of the recent ones), then the presumption from the spec's words.
 */
export function estimateWeight(input: {
  spec: string
  explicit?: WorkWeight
  history: readonly WeightRun[]
}): WeightEstimate {
  const { kind, label } = presumedKind(input.spec)
  const name = label ?? 'this work'
  if (input.explicit) {
    return {
      weight: input.explicit,
      kind,
      source: 'explicit',
      why: `${input.explicit}: --weight`,
      ramMib: null
    }
  }
  const runs = input.history.slice(-5)
  if (runs.length >= WEIGHT_HISTORY_MIN_RUNS) {
    const minutes = median(runs.map((r) => r.minutes))
    const ram = median(runs.map((r) => r.peakRamMib))
    const cpu = median(runs.map((r) => r.peakCpu))
    const heavy = minutes >= HEAVY_MINUTES || ram >= HEAVY_RAM_MIB || cpu >= HEAVY_CPU
    const weight: WorkWeight = heavy ? 'heavy' : 'light'
    return {
      weight,
      kind,
      source: 'history',
      why: `${weight}: ${name} took ${Math.round(minutes)} min / ${formatMib(ram)} / ${cpu.toFixed(1)} CPU (median of last ${runs.length} runs)`,
      ramMib: Math.max(...runs.map((r) => r.peakRamMib))
    }
  }
  return label
    ? {
        weight: 'heavy',
        kind,
        source: 'presumption',
        why: `heavy: the spec names a ${label}`,
        ramMib: null
      }
    : {
        weight: 'light',
        kind,
        source: 'presumption',
        why: 'light: the spec names no build, check, test suite, toolchain or large merge',
        ramMib: null
      }
}

/** A host as the recommendation sees it. */
export type AdviceHost = {
  environmentId: string
  name: string
  /** Its pool, when it is a pool member or pod; null for a VM or other fixed host. */
  pool: string | null
  /** Why placement would refuse this work there now; null when it fits. */
  refusal: string | null
  /** RAM a new start may still take there; null when it reports none. */
  freeRamMib: number | null
  /** Heavy runs of this coordinator in flight there, and how many of them are full checks. */
  heavyRuns: number
  fullChecks: number
}

/** An on-demand pool that can make a pod for a start of a given size. */
export type AdvicePool = { name: string; takesHeavy: boolean; maxPodRamMib: number | null }

export type PlacementAdvice =
  /** Run it as asked: --on named a host, the work is light, or no worker host exists. */
  | { kind: 'as-asked'; why: string }
  | { kind: 'host'; environmentId: string; name: string; why: string }
  /** No VM or pod fits: make a pod of this size on the pool and keep it for the next heavy run. */
  | { kind: 'grow-pool'; pool: string; ramMib: number; why: string }
  | { kind: 'needs-decision'; why: string }

function fitText(host: AdviceHost): string {
  const free = host.freeRamMib === null ? 'free RAM unknown' : `${formatMib(host.freeRamMib)} free`
  const runs = host.heavyRuns === 0 ? 'no heavy run' : `${host.heavyRuns} heavy run(s)`
  return `${host.pool ? `pool ${host.pool} member` : 'VM'}, ${free}, ${runs} in flight`
}

function pick(hosts: readonly AdviceHost[]): AdviceHost | undefined {
  return hosts.toSorted(
    (a, b) =>
      a.heavyRuns - b.heavyRuns ||
      (b.freeRamMib ?? -1) - (a.freeRamMib ?? -1) ||
      a.name.localeCompare(b.name)
  )[0]
}

/**
 * Where a start without --on runs. Explicit --on wins; light work runs here. Heavy work never
 * lands on the coordinator while a worker host exists: the fitting VM with the fewest heavy runs
 * and the most free RAM, else such a pool member, else a new pod sized for it on an on-demand
 * pool, else the person decides. A full check never joins another on the same host.
 */
export function adviseStart(input: {
  on: string | undefined
  estimate: WeightEstimate
  needsRamMib: number
  hosts: readonly AdviceHost[]
  pools: readonly AdvicePool[]
}): PlacementAdvice {
  const { estimate } = input
  if (input.on !== undefined) {
    return { kind: 'as-asked', why: `--on ${input.on} was named` }
  }
  if (estimate.weight === 'light') {
    return { kind: 'as-asked', why: estimate.why }
  }
  const workers = input.hosts.filter((h) => h.environmentId !== COORDINATOR_HOST_ID)
  const pools = input.pools.filter((p) => p.takesHeavy)
  if (workers.length === 0 && pools.length === 0) {
    return { kind: 'as-asked', why: `${estimate.why}; no worker host is registered` }
  }
  const serialized = (h: AdviceHost) => estimate.kind !== 'full-check' || h.fullChecks === 0
  const fits = workers.filter((h) => h.refusal === null)
  const open = fits.filter(serialized)
  const chosen = pick(open.filter((h) => !h.pool)) ?? pick(open.filter((h) => h.pool))
  if (chosen) {
    return {
      kind: 'host',
      environmentId: chosen.environmentId,
      name: chosen.name,
      why: `${estimate.why}; placed on ${chosen.name} (${fitText(chosen)})`
    }
  }
  const pool = pools.find((p) => p.maxPodRamMib === null || p.maxPodRamMib >= input.needsRamMib)
  if (pool) {
    return {
      kind: 'grow-pool',
      pool: pool.name,
      ramMib: input.needsRamMib,
      why: `${estimate.why}; no VM or pod fits ${formatMib(input.needsRamMib)}, so pool ${pool.name} makes a pod that size and keeps it idle for the next heavy run`
    }
  }
  const busy = fits.length > open.length ? 'every fitting host already runs a full check' : null
  const refused = workers.map((h) => `${h.name} ${h.refusal ?? 'runs a full check'}`)
  return {
    kind: 'needs-decision',
    why: `${estimate.why}; ${busy ?? 'no worker host fits'} (${refused.join('; ') || 'none listed'})`
  }
}
