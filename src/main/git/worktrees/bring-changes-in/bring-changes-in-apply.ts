import { randomUUID } from 'node:crypto'
import type { GitRuntimeOptions } from '../../command-runner/git-runtime-options'
import { runWithGitReadCacheInvalidation } from '../../source-control/git-read-cache-invalidation'
import type {
  BringChangesInMode,
  BringChangesInPreview,
  BringChangesInRequest,
  BringChangesInResult,
  BringChangesInUndoResult
} from '../../../../shared/git/worktrees/bring-changes-in'
import {
  PREVIEW_IDENTITY_ENV,
  createGitRun,
  firstLine,
  resolveMainCheckoutPath,
  type GitRun
} from './bring-changes-in-git'
import { planBringChangesIn } from './bring-changes-in-plan'
import {
  captureWriteScope,
  moveCheckoutFiles,
  objectIds,
  readCheckoutStatus,
  type CheckoutWriteScope
} from './bring-changes-in-restore'
import { errorMessage } from '../../../../shared/errors/error-message'

type Change = { paths: string[]; createdPaths: string[]; removedPaths: string[] }

function reversed(change: Change): Change {
  return {
    paths: change.paths,
    createdPaths: change.removedPaths,
    removedPaths: change.createdPaths
  }
}

type UndoReceipt = {
  callerId: string
  mainPath: string
  mode: BringChangesInMode
  oldHead: string
  /** The main checkout's HEAD after the apply (unchanged in staged mode). */
  newHead: string
  resultTree: string
  paths: string[]
  /** Paths the apply created and removed; Undo does the reverse. */
  createdPaths: string[]
  removedPaths: string[]
  createdAt: number
}

// Why in memory and short-lived: Undo is offered only while it can be exact; a restart forgets it.
const UNDO_LIFETIME_MS = 60 * 60 * 1000
const MAX_RECEIPTS = 32
const receipts = new Map<string, UndoReceipt>()
const checkoutLocks = new Map<string, Promise<unknown>>()

/** One write at a time per main checkout on this host. */
async function withCheckoutLock<T>(mainPath: string, run: () => Promise<T>): Promise<T> {
  const previous = checkoutLocks.get(mainPath) ?? Promise.resolve()
  const next = previous.catch(() => undefined).then(run)
  checkoutLocks.set(mainPath, next)
  try {
    return await next
  } finally {
    if (checkoutLocks.get(mainPath) === next) {
      checkoutLocks.delete(mainPath)
    }
  }
}

function rememberReceipt(receipt: UndoReceipt): string {
  const now = Date.now()
  for (const [id, existing] of receipts) {
    if (now - existing.createdAt > UNDO_LIFETIME_MS || existing.mainPath === receipt.mainPath) {
      receipts.delete(id)
    }
  }
  for (const oldest of receipts.keys()) {
    if (receipts.size < MAX_RECEIPTS) {
      break
    }
    receipts.delete(oldest)
  }
  const id = randomUUID()
  receipts.set(id, receipt)
  return id
}

export async function previewBringChangesIn(
  worktreePath: string,
  options: GitRuntimeOptions
): Promise<BringChangesInPreview> {
  return (await planBringChangesIn(createGitRun(options), worktreePath, options)).preview
}

async function readHead(git: GitRun, mainPath: string): Promise<string> {
  return firstLine(await git(mainPath, ['rev-parse', '--verify', 'HEAD^{commit}']))
}

/** The commit the main checkout's branch moves to in merge mode: a fast-forward when possible. */
async function mergeCommit(
  git: GitRun,
  preview: BringChangesInPreview,
  sourceCommit: string,
  mainHead: string,
  resultTree: string
): Promise<string> {
  const fastForward = await git(preview.mainPath, [
    'merge-base',
    '--is-ancestor',
    mainHead,
    sourceCommit
  ])
    .then(() => true)
    .catch(() => false)
  if (fastForward) {
    return sourceCommit
  }
  const into = preview.mainBranch ? ` into ${preview.mainBranch}` : ''
  const message = `Merge branch '${preview.sourceBranch ?? sourceCommit.slice(0, 12)}'${into}`
  return firstLine(
    await git(preview.mainPath, [
      'commit-tree',
      resultTree,
      '-p',
      mainHead,
      '-p',
      sourceCommit,
      '-m',
      message
    ])
  )
}

export async function applyBringChangesIn(
  worktreePath: string,
  request: BringChangesInRequest,
  callerId: string,
  options: GitRuntimeOptions
): Promise<BringChangesInResult> {
  const git = createGitRun(options)
  const lockKey = (await resolveMainCheckoutPath(git, worktreePath)) ?? worktreePath
  return withCheckoutLock(lockKey, () =>
    runWithGitReadCacheInvalidation(async () => {
      // Merge mode records the task's uncommitted files in a commit under the user's own name.
      const plan = await planBringChangesIn(
        git,
        worktreePath,
        options,
        request.mode === 'merge' ? undefined : PREVIEW_IDENTITY_ENV
      )
      const { preview, source } = plan
      if (preview.status === 'blocked') {
        return { status: 'blocked', blockers: preview.blockers }
      }
      if (
        preview.status !== 'ready' ||
        !source ||
        preview.mainHead !== request.expectedMainHead ||
        preview.resultTree !== request.expectedResultTree
      ) {
        return { status: 'stale' }
      }
      const mainPath = preview.mainPath
      const mainHead = request.expectedMainHead
      const resultTree = request.expectedResultTree
      const newHead =
        request.mode === 'merge'
          ? await mergeCommit(git, preview, source.commit, mainHead, resultTree)
          : mainHead
      const change = {
        paths: plan.paths,
        createdPaths: plan.createdPaths,
        removedPaths: plan.removedPaths
      }
      const scope = await captureWriteScope(git, mainPath, change)
      const moved = await moveCheckoutFiles(git, mainPath, mainHead, resultTree, scope)
      if (!moved.ok) {
        return moved.inTheWay
          ? {
              status: 'blocked',
              blockers: [{ kind: 'main-files-in-the-way', paths: moved.inTheWay }]
            }
          : { status: 'failed', message: moved.message, restored: moved.restored }
      }
      if (request.mode === 'merge') {
        const reflog = `orca: bring changes in from ${preview.sourceBranch ?? 'task'}`
        try {
          await git(mainPath, ['update-ref', '-m', reflog, 'HEAD', newHead, mainHead])
        } catch (error) {
          const back = await moveCheckoutFiles(
            git,
            mainPath,
            resultTree,
            mainHead,
            await captureWriteScope(git, mainPath, reversed(change))
          )
          const message = errorMessage(error)
          const restored =
            (back.ok || back.restored) &&
            (await readCheckoutStatus(git, mainPath)) === scope.statusBefore
          return { status: 'failed', message, restored }
        }
      }
      const undoId = rememberReceipt({
        callerId,
        mainPath,
        mode: request.mode,
        oldHead: mainHead,
        newHead,
        resultTree,
        ...change,
        createdAt: Date.now()
      })
      return { status: 'applied', mode: request.mode, fileCount: preview.files.length, undoId }
    })
  )
}

/** Reverses one apply exactly, or refuses when HEAD or any file it brought has changed since. */
export async function undoBringChangesIn(
  undoId: string,
  callerId: string,
  options: GitRuntimeOptions
): Promise<BringChangesInUndoResult> {
  const receipt = receipts.get(undoId)
  if (
    !receipt ||
    receipt.callerId !== callerId ||
    Date.now() - receipt.createdAt > UNDO_LIFETIME_MS
  ) {
    return { status: 'unavailable', reason: 'expired' }
  }
  const git = createGitRun(options)
  return withCheckoutLock(receipt.mainPath, () =>
    runWithGitReadCacheInvalidation(async (): Promise<BringChangesInUndoResult> => {
      const { mainPath } = receipt
      if (receipts.get(undoId) !== receipt) {
        return { status: 'unavailable', reason: 'expired' }
      }
      if ((await readHead(git, mainPath)) !== receipt.newHead) {
        return { status: 'unavailable', reason: 'changed' }
      }
      // Exact only while the index still holds what the apply put there (an unstaged file is not).
      const [indexed, brought] = await Promise.all([
        objectIds(
          git,
          mainPath,
          receipt.paths.map((p) => `:${p}`)
        ),
        objectIds(
          git,
          mainPath,
          receipt.paths.map((p) => `${receipt.resultTree}:${p}`)
        )
      ])
      if (indexed.some((oid, index) => oid !== brought[index])) {
        return { status: 'unavailable', reason: 'changed' }
      }
      const undoChange = reversed(receipt)
      const scope: CheckoutWriteScope = await captureWriteScope(git, mainPath, undoChange)
      const moved = await moveCheckoutFiles(
        git,
        mainPath,
        receipt.resultTree,
        receipt.oldHead,
        scope
      )
      if (!moved.ok) {
        return moved.restored
          ? { status: 'unavailable', reason: 'changed' }
          : { status: 'failed', message: moved.message }
      }
      if (receipt.mode === 'merge') {
        try {
          await git(mainPath, [
            'update-ref',
            '-m',
            'orca: undo bring changes in',
            'HEAD',
            receipt.oldHead,
            receipt.newHead
          ])
        } catch (error) {
          await moveCheckoutFiles(
            git,
            mainPath,
            receipt.oldHead,
            receipt.resultTree,
            await captureWriteScope(git, mainPath, reversed(undoChange))
          )
          return {
            status: 'failed',
            message: errorMessage(error)
          }
        }
      }
      receipts.delete(undoId)
      return { status: 'undone' }
    })
  )
}
