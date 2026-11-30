import type { WorkWeight } from './host-registry-contract'

/** What a host reports about its capacity in each full status.get (claims for fit, never trust). */
export type HostResources = {
  /** The memory this process may use: the cgroup limit when one is set, else the machine's. */
  ramTotalMib: number
  /** Memory available now (cgroup-aware where the runtime can tell). */
  ramAvailableMib: number
  /** CPUs this process may use: a cgroup CPU limit (a pod's) when below the machine's. */
  cpuCount: number
  /** One-minute load average (the node's, inside a pod); null where the OS has none (Windows). */
  load1: number | null
  /** Free space on the volume the host keeps worktrees on; null when it could not tell. */
  diskFreeMib: number | null
  /** Whether a pnpm content store already exists there (a warm dependency cache). */
  pnpmStore: boolean
}

/** Named resource estimates for work; a task names one or sets its own numbers. */
export const WORK_PROFILES = ['light', 'agent', 'heavy', 'typecheck'] as const
export type WorkProfile = (typeof WORK_PROFILES)[number]

/** What one start is expected to use while it runs (like a Kubernetes request). */
export type WorkNeeds = {
  profile: WorkProfile | 'custom'
  ramMib: number
  diskMib: number
  cpu: number
}

const PROFILE_NEEDS: Readonly<Record<WorkProfile, Omit<WorkNeeds, 'profile'>>> = {
  // Reviews and small edits.
  light: { ramMib: 1024, diskMib: 512, cpu: 0.5 },
  // An agent with no build of its own.
  agent: { ramMib: 1536, diskMib: 1024, cpu: 1 },
  // Builds and test runs.
  heavy: { ramMib: 4096, diskMib: 4096, cpu: 2 },
  // A full TypeScript typecheck of a large repo.
  typecheck: { ramMib: 8192, diskMib: 4096, cpu: 2 }
}

export type WorkNeedsRequest = {
  weight: WorkWeight
  profile?: WorkProfile
  ramMib?: number
  diskMib?: number
}

/** The start's needs: its profile (light work defaults to light, heavy to heavy) with overrides. */
export function workNeeds(request: WorkNeedsRequest): WorkNeeds {
  const profile = request.profile ?? request.weight
  const base = PROFILE_NEEDS[profile]
  const custom = request.ramMib !== undefined || request.diskMib !== undefined
  return {
    profile: custom ? 'custom' : profile,
    ramMib: request.ramMib ?? base.ramMib,
    diskMib: request.diskMib ?? base.diskMib,
    cpu: base.cpu
  }
}

/** Needs assumed for running work placed before needs were recorded. */
export const UNRECORDED_WORK_NEEDS: WorkNeeds = { profile: 'agent', ...PROFILE_NEEDS.agent }

/** Owner-set per host; null keeps the default. */
export type HostResourcePolicy = { ramReserveMib: number | null; diskFloorMib: number | null }

export const DEFAULT_RESOURCE_POLICY: HostResourcePolicy = {
  ramReserveMib: null,
  diskFloorMib: null
}

/** Memory kept free for the host itself: max(1.5 GiB, 10% of its RAM) unless the owner set one. */
export function hostRamReserveMib(ramTotalMib: number, policy: HostResourcePolicy): number {
  return policy.ramReserveMib ?? Math.max(1536, Math.round(ramTotalMib * 0.1))
}

/** Disk always left free on the worktree volume. */
export function hostDiskFloorMib(policy: HostResourcePolicy): number {
  return policy.diskFloorMib ?? 4096
}

/** Needs of this coordinator's work on a host, split by whether its last report already shows it. */
export type HostCommitments = {
  /** Every running or starting piece of work placed there, by its declared needs. */
  committedRamMib: number
  committedDiskMib: number
  /** The part started after the host's last report (in flight, or too new to show in its free RAM). */
  unseenRamMib: number
  unseenDiskMib: number
}

export const NO_COMMITMENTS: HostCommitments = {
  committedRamMib: 0,
  committedDiskMib: 0,
  unseenRamMib: 0,
  unseenDiskMib: 0
}

export function addNeeds(commitments: HostCommitments, needs: WorkNeeds): HostCommitments {
  return {
    committedRamMib: commitments.committedRamMib + needs.ramMib,
    committedDiskMib: commitments.committedDiskMib + needs.diskMib,
    unseenRamMib: commitments.unseenRamMib + needs.ramMib,
    unseenDiskMib: commitments.unseenDiskMib + needs.diskMib
  }
}

/** A host's room as host-list shows it: the owner's limits and what this coordinator's work holds. */
export type HostRoom = {
  ramReserveMib: number | null
  diskFloorMib: number
  /** Overrides the owner set; null fields use the defaults. */
  policy: HostResourcePolicy
  committedRamMib: number
  /** Starts sent there that have not answered yet (counted, as they may be running). */
  unconfirmedStarts: number
  /** RAM a new start may still take; null when the host reports no resources. */
  ramLeftMib: number | null
}

export function formatMib(mib: number): string {
  return mib >= 1024 ? `${(mib / 1024).toFixed(1)} GiB` : `${Math.round(mib)} MiB`
}
