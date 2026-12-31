import { lstat, open, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Stats } from 'node:fs'
import { isPathInsideOrEqual } from '#shared/file-access/cross-platform-path'
import { mapWithConcurrency } from '#shared/concurrency/map-with-concurrency'
import {
  CACHEDIR_TAG_SIGNATURE,
  REINSTALLABLE_FOLDER_MIN_BYTES,
  type ReinstallableFolder,
  type ReinstallableFolderKind
} from '#shared/workspace-disk-space/reinstallable-folders'
import type { GitRuntimeOptions } from '../../git/command-runner/git-runtime-options'
import { listIgnoredPaths } from '../../git/worktrees/removal/worktree-at-risk-local-files'
import { scanLocalEntry } from './workspace-space-local-scan'
import { WorkspaceSpaceScanCancelledError } from './workspace-space-scan-control'

const LIST_DEADLINE_MS = 15_000
const SIZE_CONCURRENCY = 2
// Shared package data: deleting it breaks other checkouts' links rather than freeing space.
const SHARED_STORE_NAMES = new Set(['.pnpm-store'])

type FindArgs = {
  worktreePath: string
  gitOptions?: GitRuntimeOptions
  signal?: AbortSignal
}

export type ReinstallableFolderScan = {
  folders: ReinstallableFolder[]
  skippedSmallCount: number
  complete: boolean
}

// Hard-linked files stay on disk through their other links, so they free nothing.
const freedBytes = (stats: Stats): number => (stats.nlink > 1 ? 0 : stats.size)

async function hasValidCacheDirTag(directory: string): Promise<boolean> {
  const tagPath = join(directory, 'CACHEDIR.TAG')
  try {
    if (!(await lstat(tagPath)).isFile()) {
      return false
    }
    const handle = await open(tagPath, 'r')
    try {
      const expected = Buffer.from(CACHEDIR_TAG_SIGNATURE)
      const { buffer, bytesRead } = await handle.read(
        Buffer.alloc(expected.length),
        0,
        expected.length,
        0
      )
      return bytesRead === expected.length && buffer.equals(expected)
    } finally {
      await handle.close()
    }
  } catch {
    return false
  }
}

/** A real directory (not a link or junction) whose resolved path stays inside the worktree. */
async function isContainedDirectory(rootRealPath: string, absolutePath: string): Promise<boolean> {
  try {
    const stats = await lstat(absolutePath)
    if (!stats.isDirectory() || stats.isSymbolicLink()) {
      return false
    }
    const resolved = await realpath(absolutePath)
    return resolved !== rootRealPath && isPathInsideOrEqual(rootRealPath, resolved)
  } catch {
    return false
  }
}

function absoluteFolderPath(worktreePath: string, relativePath: string): string {
  return join(worktreePath, ...relativePath.split('/').filter(Boolean))
}

async function classifyIgnoredDirectory(
  rootRealPath: string,
  worktreePath: string,
  relativePath: string
): Promise<ReinstallableFolderKind | null> {
  // Git's --directory marks wholly ignored, wholly untracked directories with a trailing slash.
  if (!relativePath.endsWith('/')) {
    return null
  }
  const segments = relativePath.slice(0, -1).split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return null
  }
  const name = segments.at(-1) ?? ''
  if (SHARED_STORE_NAMES.has(name)) {
    return null
  }
  const absolutePath = absoluteFolderPath(worktreePath, relativePath)
  if (!(await isContainedDirectory(rootRealPath, absolutePath))) {
    return null
  }
  if (name === 'node_modules') {
    return 'node-modules'
  }
  return (await hasValidCacheDirTag(absolutePath)) ? 'cache-dir' : null
}

/**
 * Git-ignored node_modules and CACHEDIR.TAG directories in a git worktree, at least
 * REINSTALLABLE_FOLDER_MIN_BYTES each. Tracked or non-ignored paths and links are never selected.
 */
export async function findReinstallableFolders(args: FindArgs): Promise<ReinstallableFolderScan> {
  const rootRealPath = await realpath(args.worktreePath)
  const listing = await listIgnoredPaths(
    args.worktreePath,
    { ...args.gitOptions, ...(args.signal ? { signal: args.signal } : {}) },
    LIST_DEADLINE_MS,
    true
  )
  const candidates: { relativePath: string; kind: ReinstallableFolderKind }[] = []
  for (const relativePath of listing.paths) {
    const kind = await classifyIgnoredDirectory(rootRealPath, args.worktreePath, relativePath)
    if (kind) {
      candidates.push({ relativePath, kind })
    }
  }
  const sized = await mapWithConcurrency(candidates, SIZE_CONCURRENCY, async (candidate) => {
    const absolutePath = absoluteFolderPath(args.worktreePath, candidate.relativePath)
    try {
      const scan = await scanLocalEntry(absolutePath, candidate.kind, freedBytes, args.signal)
      return { ...candidate, sizeBytes: scan.sizeBytes }
    } catch (error) {
      if (error instanceof WorkspaceSpaceScanCancelledError) {
        throw error
      }
      return null
    }
  })
  const folders: ReinstallableFolder[] = []
  let skippedSmallCount = 0
  for (const folder of sized) {
    if (!folder) {
      continue
    }
    if (folder.sizeBytes < REINSTALLABLE_FOLDER_MIN_BYTES) {
      skippedSmallCount += 1
    } else {
      folders.push(folder)
    }
  }
  folders.sort((a, b) => b.sizeBytes - a.sizeBytes || a.relativePath.localeCompare(b.relativePath))
  return { folders, skippedSmallCount, complete: listing.complete }
}

/** Deletes only requested paths that a fresh scan still selects; rm unlinks links instead of following them. */
export async function freeReinstallableFolders(
  args: FindArgs & { relativePaths: readonly string[] }
): Promise<{ freedBytes: number; deletedPaths: string[]; failedPaths: string[] }> {
  const requested = new Set(args.relativePaths)
  const rootRealPath = await realpath(args.worktreePath)
  const { folders } = await findReinstallableFolders(args)
  let freed = 0
  const deletedPaths: string[] = []
  const failedPaths: string[] = []
  for (const folder of folders) {
    if (!requested.has(folder.relativePath)) {
      continue
    }
    if (args.signal?.aborted) {
      break
    }
    const absolutePath = absoluteFolderPath(args.worktreePath, folder.relativePath)
    // Recheck right before deleting: a parent swapped for a link since the scan must not lead outside.
    if (!(await isContainedDirectory(rootRealPath, absolutePath))) {
      failedPaths.push(folder.relativePath)
      continue
    }
    try {
      await rm(absolutePath, { recursive: true, maxRetries: 2 })
      freed += folder.sizeBytes
      deletedPaths.push(folder.relativePath)
    } catch {
      failedPaths.push(folder.relativePath)
    }
  }
  return { freedBytes: freed, deletedPaths, failedPaths }
}
