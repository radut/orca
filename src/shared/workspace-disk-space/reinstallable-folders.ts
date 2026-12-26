/** Folders a package manager or build tool recreates, freed from a worktree kept for its local changes. */
export const REINSTALLABLE_FOLDER_MIN_BYTES = 50 * 1024 * 1024
/** https://bford.info/cachedir/ */
export const CACHEDIR_TAG_SIGNATURE = 'Signature: 8a477f597d28d172789f06886806bc55'

export type ReinstallableFolderKind = 'node-modules' | 'cache-dir'

export type ReinstallableFolder = {
  /** Relative to the worktree, `/`-separated as git prints it, with a trailing `/`. */
  relativePath: string
  kind: ReinstallableFolderKind
  /** Bytes deletion frees: hard-linked files (pnpm stores) count as zero. */
  sizeBytes: number
}

export type ReinstallableFoldersRefusal =
  | 'not-found'
  | 'folder-workspace'
  | 'live-terminal'
  | 'live-agent'
  | 'activity-unknown'

export type ReinstallableFoldersListResult =
  | {
      ok: true
      folders: ReinstallableFolder[]
      skippedSmallCount: number
      /** False when git's listing stopped early, so more folders may exist. */
      complete: boolean
    }
  | { ok: false; reason: ReinstallableFoldersRefusal }

export type ReinstallableFoldersFreeResult =
  | { ok: true; freedBytes: number; deletedPaths: string[]; failedPaths: string[] }
  | { ok: false; reason: ReinstallableFoldersRefusal }
