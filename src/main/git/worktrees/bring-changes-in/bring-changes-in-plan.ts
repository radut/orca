import { loadCommitChanges } from '../../source-control/comparisons/branch-change-entries'
import type { GitRuntimeOptions } from '../../command-runner/git-runtime-options'
import {
  BRING_CHANGES_IN_BLOCKER_PATH_LIMIT,
  type BringChangesInBlocker,
  type BringChangesInPreview
} from '../../../../shared/git/worktrees/bring-changes-in'
import {
  PREVIEW_IDENTITY_ENV,
  firstLine,
  nulFields,
  operationBlocker,
  parseNameStatus,
  parsePorcelainChangedPaths,
  findPathsInTheWay,
  readCheckoutOperation,
  resolveMainCheckoutPath,
  samePath,
  snapshotTaskCheckout,
  type GitRun,
  type SourceSnapshot
} from './bring-changes-in-git'

export class BringChangesInUnavailableError extends Error {}

/** Everything apply needs, computed without writing to either checkout. */
export type BringChangesInPlan = {
  preview: BringChangesInPreview
  source: SourceSnapshot | null
  /** Paths whose content differs between the main checkout's HEAD and the result. */
  paths: string[]
  /** Of `paths`, the ones the main checkout's HEAD does not have. */
  createdPaths: string[]
  /** Of `paths`, the ones the main checkout's HEAD has and the result does not. */
  removedPaths: string[]
}

function capped(paths: string[]): string[] {
  return paths.slice(0, BRING_CHANGES_IN_BLOCKER_PATH_LIMIT)
}

async function readBranch(git: GitRun, checkoutPath: string): Promise<string | null> {
  const name = firstLine(
    await git(checkoutPath, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => '')
  )
  return name || null
}

async function readHead(git: GitRun, checkoutPath: string): Promise<string | null> {
  const head = await git(checkoutPath, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']).catch(
    () => ''
  )
  return firstLine(head) || null
}

type MergeTreeResult = { tree: string; conflicts: string[] } | { unrelated: true }

function failureField(error: unknown, field: 'stdout' | 'stderr' | 'code'): unknown {
  return typeof error === 'object' && error !== null && field in error
    ? Reflect.get(error, field)
    : undefined
}

function failureText(error: unknown, field: 'stdout' | 'stderr'): string {
  const value = failureField(error, field)
  return typeof value === 'string' ? value : ''
}

/** Three-way merge in the object store only: neither checkout's files or index change. */
async function mergeTrees(
  git: GitRun,
  mainPath: string,
  mainHead: string,
  sourceCommit: string
): Promise<MergeTreeResult> {
  const args = ['merge-tree', '--write-tree', '--name-only', '-z', '--no-messages']
  try {
    const [tree] = nulFields(await git(mainPath, [...args, mainHead, sourceCommit]))
    return { tree, conflicts: [] }
  } catch (error) {
    const stderr = failureText(error, 'stderr')
    if (/unrelated histories/i.test(stderr)) {
      return { unrelated: true }
    }
    const fields = failureText(error, 'stdout').split('\0')
    const tree = fields[0] ?? ''
    if (failureField(error, 'code') === 1 && /^[0-9a-f]{40,64}$/.test(tree)) {
      const end = fields.indexOf('', 1)
      const conflicts = [...new Set(fields.slice(1, end === -1 ? undefined : end))]
      return { tree, conflicts }
    }
    if (/usage: git merge-tree|unknown option/i.test(stderr)) {
      throw new BringChangesInUnavailableError(
        'Bringing changes in needs Git 2.38 or newer on the host that owns this repository.'
      )
    }
    throw error
  }
}

/** Files of the main checkout that the changes would overwrite: its own edits, staged files or untracked files. */
async function findFilesInTheWay(
  git: GitRun,
  mainPath: string,
  statuses: Map<string, string>
): Promise<string[]> {
  const changed = parsePorcelainChangedPaths(
    await git(mainPath, ['status', '--porcelain=v1', '-z', '--untracked-files=no'])
  )
  const pathsWith = (letter: string) =>
    [...statuses].filter(([, status]) => status === letter).map(([filePath]) => filePath)
  const occupied = new Set(await findPathsInTheWay(mainPath, pathsWith('A'), pathsWith('D')))
  return [...statuses.keys()].filter((filePath) => changed.has(filePath) || occupied.has(filePath))
}

export async function planBringChangesIn(
  git: GitRun,
  worktreePath: string,
  options: GitRuntimeOptions,
  commitEnv: NodeJS.ProcessEnv | undefined = PREVIEW_IDENTITY_ENV
): Promise<BringChangesInPlan> {
  const mainPath = await resolveMainCheckoutPath(git, worktreePath)
  const topLevel = firstLine(await git(worktreePath, ['rev-parse', '--show-toplevel']))
  if (!mainPath || samePath(mainPath, topLevel)) {
    throw new BringChangesInUnavailableError(
      'This workspace is the main checkout, or the repository has none.'
    )
  }
  const [mainBranch, mainHead, sourceBranch] = await Promise.all([
    readBranch(git, mainPath),
    readHead(git, mainPath),
    readBranch(git, worktreePath)
  ])
  const preview: BringChangesInPreview = {
    status: 'blocked',
    mainPath,
    mainBranch,
    mainHead,
    sourceBranch,
    includesUncommitted: false,
    commitCount: 0,
    resultTree: null,
    previewCommit: null,
    files: [],
    blockers: []
  }
  const blocked = (blocker: BringChangesInBlocker): BringChangesInPlan => ({
    preview: { ...preview, blockers: [blocker] },
    source: null,
    paths: [],
    createdPaths: [],
    removedPaths: []
  })
  if (!mainHead) {
    return blocked({ kind: 'main-unborn' })
  }
  if (await readCheckoutOperation(git, worktreePath)) {
    return blocked({ kind: 'task-operation' })
  }
  const unmerged = [
    ...new Set(
      nulFields(await git(worktreePath, ['ls-files', '--unmerged', '-z'])).map((line) =>
        line.slice(line.indexOf('\t') + 1)
      )
    )
  ]
  if (unmerged.length > 0) {
    return blocked({ kind: 'task-unresolved', paths: capped(unmerged) })
  }
  const label = sourceBranch ?? 'task'
  const source = await snapshotTaskCheckout(
    git,
    worktreePath,
    `${label}: uncommitted changes`,
    commitEnv
  )
  preview.includesUncommitted = source.includesUncommitted
  preview.commitCount = Number.parseInt(
    firstLine(await git(mainPath, ['rev-list', '--count', `${mainHead}..${source.head}`])),
    10
  )
  const mainOperation = await readCheckoutOperation(git, mainPath)
  if (mainOperation) {
    return blocked(operationBlocker(mainOperation))
  }
  const merged = await mergeTrees(git, mainPath, mainHead, source.commit)
  if ('unrelated' in merged) {
    return blocked({ kind: 'unrelated-histories' })
  }
  if (merged.conflicts.length > 0) {
    return blocked({ kind: 'conflicts', paths: capped(merged.conflicts) })
  }
  const mainTree = firstLine(await git(mainPath, ['rev-parse', `${mainHead}^{tree}`]))
  if (merged.tree === mainTree) {
    return {
      preview: { ...preview, status: 'nothing', resultTree: merged.tree },
      source,
      paths: [],
      createdPaths: [],
      removedPaths: []
    }
  }
  const statuses = parseNameStatus(
    await git(mainPath, [
      'diff-tree',
      '-r',
      '-z',
      '--name-status',
      '--no-renames',
      mainTree,
      merged.tree
    ])
  )
  const previewCommit = firstLine(
    await git(mainPath, ['commit-tree', merged.tree, '-p', mainHead, '-m', `Preview: ${label}`], {
      env: PREVIEW_IDENTITY_ENV
    })
  )
  const files = await loadCommitChanges(mainPath, mainHead, previewCommit, options)
  const inTheWay = await findFilesInTheWay(git, mainPath, statuses)
  const blockers: BringChangesInBlocker[] =
    inTheWay.length > 0 ? [{ kind: 'main-files-in-the-way', paths: capped(inTheWay) }] : []
  return {
    preview: {
      ...preview,
      status: blockers.length > 0 ? 'blocked' : 'ready',
      resultTree: merged.tree,
      previewCommit,
      files,
      blockers
    },
    source,
    paths: [...statuses.keys()],
    createdPaths: [...statuses]
      .filter(([, status]) => status === 'A')
      .map(([filePath]) => filePath),
    removedPaths: [...statuses].filter(([, status]) => status === 'D').map(([filePath]) => filePath)
  }
}
