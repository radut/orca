import type { GitBranchChangeEntry } from '../diff/git-diff-compare-types'

/** `staged`: the changes land uncommitted (staged) in the main checkout. `merge`: a commit on its branch. */
export type BringChangesInMode = 'staged' | 'merge'

export type BringChangesInBlocker =
  | { kind: 'main-operation'; operation: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'bisect' }
  /** The main checkout's own uncommitted, staged or untracked files sit at paths the changes touch. */
  | { kind: 'main-files-in-the-way'; paths: string[] }
  | { kind: 'conflicts'; paths: string[] }
  | { kind: 'task-unresolved'; paths: string[] }
  | { kind: 'task-operation' }
  | { kind: 'main-unborn' }
  | { kind: 'unrelated-histories' }

export type BringChangesInPreview = {
  status: 'ready' | 'blocked' | 'nothing'
  mainPath: string
  /** Null when the main checkout has a detached HEAD. */
  mainBranch: string | null
  mainHead: string | null
  sourceBranch: string | null
  /** The task's uncommitted (and untracked, not ignored) files are part of the changes. */
  includesUncommitted: boolean
  /** Task commits the main checkout does not have yet. */
  commitCount: number
  /** The tree the main checkout's files would hold; apply refuses if it changed since. */
  resultTree: string | null
  /** A commit of `resultTree` on top of `mainHead`, so the diff view can show each file. */
  previewCommit: string | null
  files: GitBranchChangeEntry[]
  blockers: BringChangesInBlocker[]
}

export type BringChangesInRequest = {
  mode: BringChangesInMode
  expectedMainHead: string
  expectedResultTree: string
}

export type BringChangesInResult =
  | {
      status: 'applied'
      mode: BringChangesInMode
      fileCount: number
      /** Present while one exact Undo is possible on this host. */
      undoId?: string
    }
  /** Something changed since the preview; nothing was written. */
  | { status: 'stale' }
  | { status: 'blocked'; blockers: BringChangesInBlocker[] }
  /** A step failed; `restored` says the main checkout was put back exactly as it was. */
  | { status: 'failed'; message: string; restored: boolean }

export type BringChangesInUndoResult =
  | { status: 'undone' }
  | { status: 'unavailable'; reason: 'expired' | 'changed' }
  | { status: 'failed'; message: string }

export const BRING_CHANGES_IN_BLOCKER_PATH_LIMIT = 50
