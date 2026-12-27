import { useEffect, useState, useSyncExternalStore } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { WorkspaceSpaceWorktree } from '#shared/workspace-disk-space/workspace-space-types'
import { LOCAL_EXECUTION_HOST_ID } from '#shared/execution-host/execution-host'
import { formatBytes } from '#shared/text/format-bytes'
import { mapWithConcurrency } from '#shared/concurrency/map-with-concurrency'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { runtimeRpcTargetForAuthorityKey } from '@/runtime/rpc/targets/runtime-client-target'
import {
  ReinstallableFoldersList,
  type ReinstallableWorkspaceEntry
} from './reinstallable-folders-list'

const HOST_CONCURRENCY = 2
const CALL_TIMEOUT_MS = 10 * 60_000

let openRequest: { id: number; targets: readonly WorkspaceSpaceWorktree[] } | null = null
let nextRequestId = 0
const listeners = new Set<() => void>()

/** Opens the review for these workspaces; each host lists and frees its own folders. */
export function openReinstallableFoldersDialog(worktrees: readonly WorkspaceSpaceWorktree[]): void {
  nextRequestId += 1
  openRequest = { id: nextRequestId, targets: worktrees }
  listeners.forEach((listener) => listener())
}

function closeDialog(): void {
  openRequest = null
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function targetFor(worktree: WorkspaceSpaceWorktree) {
  return runtimeRpcTargetForAuthorityKey(worktree.executionHostId ?? LOCAL_EXECUTION_HOST_ID)
}

function initialEntry(worktree: WorkspaceSpaceWorktree): ReinstallableWorkspaceEntry {
  const base = {
    worktreeId: worktree.worktreeId,
    displayName: worktree.displayName,
    folders: [],
    skippedSmallCount: 0
  }
  if (worktree.isFolder) {
    return { ...base, state: 'skipped', reason: 'folder-workspace' }
  }
  return targetFor(worktree)
    ? { ...base, state: 'loading' }
    : { ...base, state: 'skipped', reason: 'no-host' }
}

type Outcome = { freedBytes: number; failedCount: number }

export function ReinstallableFoldersDialogHost(): React.JSX.Element | null {
  const request = useSyncExternalStore(subscribe, () => openRequest)
  return request ? <ReinstallableFoldersDialog key={request.id} targets={request.targets} /> : null
}

function ReinstallableFoldersDialog({
  targets
}: {
  targets: readonly WorkspaceSpaceWorktree[]
}): React.JSX.Element {
  const t = useTranslate()
  const [entries, setEntries] = useState(() => targets.map(initialEntry))
  const [freeing, setFreeing] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const pending = targets.filter((worktree) => initialEntry(worktree).state === 'loading')
    const update = (worktreeId: string, patch: Partial<ReinstallableWorkspaceEntry>): void =>
      setEntries((current) =>
        current.map((entry) => (entry.worktreeId === worktreeId ? { ...entry, ...patch } : entry))
      )
    void mapWithConcurrency(pending, HOST_CONCURRENCY, async (worktree) => {
      try {
        const result = await callRuntimeRpc(
          targetFor(worktree)!,
          'workspaceSpace.listReinstallableFolders',
          { worktreeId: worktree.worktreeId },
          { signal: controller.signal, timeoutMs: CALL_TIMEOUT_MS }
        )
        update(
          worktree.worktreeId,
          result.ok
            ? {
                state: 'ready',
                folders: result.folders,
                skippedSmallCount: result.skippedSmallCount
              }
            : { state: 'skipped', reason: result.reason }
        )
      } catch {
        if (!controller.signal.aborted) {
          update(worktree.worktreeId, { state: 'skipped', reason: 'error' })
        }
      }
    })
    return () => controller.abort()
  }, [targets])

  const selected = entries.filter((entry) => entry.folders.length > 0)
  const folderCount = selected.reduce((sum, entry) => sum + entry.folders.length, 0)
  const totalBytes = selected.reduce(
    (sum, entry) => sum + entry.folders.reduce((inner, folder) => inner + folder.sizeBytes, 0),
    0
  )
  const checking = entries.some((entry) => entry.state === 'loading')

  const freeConfirmed = async (): Promise<void> => {
    setFreeing(true)
    const results = await mapWithConcurrency(selected, HOST_CONCURRENCY, async (entry) => {
      const worktree = targets.find((candidate) => candidate.worktreeId === entry.worktreeId)
      const target = worktree ? targetFor(worktree) : null
      try {
        const result = target
          ? await callRuntimeRpc(
              target,
              'workspaceSpace.freeReinstallableFolders',
              {
                worktreeId: entry.worktreeId,
                relativePaths: entry.folders.map((folder) => folder.relativePath)
              },
              { timeoutMs: CALL_TIMEOUT_MS }
            )
          : null
        return result?.ok
          ? {
              freedBytes: result.freedBytes,
              failedCount: entry.folders.length - result.deletedPaths.length
            }
          : { freedBytes: 0, failedCount: entry.folders.length }
      } catch {
        return { freedBytes: 0, failedCount: entry.folders.length }
      }
    })
    setOutcome({
      freedBytes: results.reduce((sum, result) => sum + result.freedBytes, 0),
      failedCount: results.reduce((sum, result) => sum + result.failedCount, 0)
    })
    setFreeing(false)
    void appStoreActions.refreshWorkspaceSpace()
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !freeing) {
          closeDialog()
        }
      }}
    >
      <DialogContent className="max-w-lg" showCloseButton={!freeing}>
        <DialogHeader>
          <DialogTitle>
            {t('workspaceSpace.reinstallable.title', 'Free reinstallable folders')}
          </DialogTitle>
          <DialogDescription>
            {t(
              'workspaceSpace.reinstallable.description',
              'Git-ignored node_modules and folders tagged with CACHEDIR.TAG, 50 MB or larger. Reinstall or rebuild to get them back. Folder workspaces without Git and workspaces with an open terminal or a working agent are skipped.'
            )}
          </DialogDescription>
        </DialogHeader>
        {outcome ? (
          <p className="text-sm">
            {t('workspaceSpace.reinstallable.freed', 'Freed {{size}}.', {
              size: formatBytes(outcome.freedBytes)
            })}
            {outcome.failedCount > 0
              ? ` ${t('workspaceSpace.reinstallable.failed', '{{count}} folders were kept.', {
                  count: outcome.failedCount,
                  defaultValue_one: '{{count}} folder was kept.'
                })}`
              : null}
          </p>
        ) : (
          <ScrollArea className="max-h-80">
            <ReinstallableFoldersList entries={entries} />
          </ScrollArea>
        )}
        <DialogFooter>
          {outcome ? (
            <Button onClick={closeDialog}>{t('workspaceSpace.reinstallable.done', 'Done')}</Button>
          ) : (
            <>
              <Button variant="outline" onClick={closeDialog} disabled={freeing}>
                {t('workspaceSpace.reinstallable.cancel', 'Cancel')}
              </Button>
              <Button
                variant="destructive"
                disabled={freeing || checking || folderCount === 0}
                onClick={() => void freeConfirmed()}
              >
                {freeing ? <LoaderCircle className="size-4 animate-spin" /> : null}
                {t('workspaceSpace.reinstallable.confirm', 'Delete {{count}} folders · {{size}}', {
                  count: folderCount,
                  size: formatBytes(totalBytes),
                  defaultValue_one: 'Delete {{count}} folder · {{size}}'
                })}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
