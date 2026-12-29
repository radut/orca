import { LoaderCircle } from 'lucide-react'
import type {
  ReinstallableFolder,
  ReinstallableFoldersRefusal
} from '#shared/workspace-disk-space/reinstallable-folders'
import { formatBytes } from '#shared/text/format-bytes'
import { useTranslate, type Translate } from '@/i18n/use-translate'

export type ReinstallableSkipReason = ReinstallableFoldersRefusal | 'no-host' | 'error'

export type ReinstallableWorkspaceEntry = {
  worktreeId: string
  displayName: string
  state: 'loading' | 'ready' | 'skipped'
  folders: ReinstallableFolder[]
  skippedSmallCount: number
  reason?: ReinstallableSkipReason
}

function skipReasonLabel(reason: ReinstallableSkipReason | undefined, t: Translate): string {
  switch (reason) {
    case 'folder-workspace':
      return t('workspaceSpace.reinstallable.skip.folder', 'Folder workspace without Git')
    case 'live-terminal':
      return t('workspaceSpace.reinstallable.skip.terminal', 'A terminal is open')
    case 'live-agent':
      return t('workspaceSpace.reinstallable.skip.agent', 'An agent is working')
    case 'activity-unknown':
      return t(
        'workspaceSpace.reinstallable.skip.unknown',
        'Terminal activity could not be checked'
      )
    case 'no-host':
      return t(
        'workspaceSpace.reinstallable.skip.noHost',
        'Its host has no Orca server to run this'
      )
    case 'not-found':
      return t('workspaceSpace.reinstallable.skip.notFound', 'Not found on its host')
    case 'error':
    case undefined:
      return t('workspaceSpace.reinstallable.skip.error', 'Could not be checked')
  }
}

export function ReinstallableFoldersList({
  entries
}: {
  entries: readonly ReinstallableWorkspaceEntry[]
}): React.JSX.Element {
  const t = useTranslate()
  const withFolders = entries.filter((entry) => entry.folders.length > 0)
  const loading = entries.filter((entry) => entry.state === 'loading')
  const skipped = entries.filter((entry) => entry.state === 'skipped')
  const empty = entries.filter((entry) => entry.state === 'ready' && entry.folders.length === 0)
  return (
    <div className="flex flex-col gap-3 text-xs">
      {withFolders.map((entry) => (
        <section key={entry.worktreeId} aria-label={entry.displayName}>
          <h3 className="mb-1 truncate font-medium text-foreground">{entry.displayName}</h3>
          <ul className="flex flex-col gap-0.5">
            {entry.folders.map((folder) => (
              <li key={folder.relativePath} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-mono" title={folder.relativePath}>
                  {folder.relativePath}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {folder.kind === 'node-modules'
                    ? t('workspaceSpace.reinstallable.kind.nodeModules', 'Dependencies')
                    : t('workspaceSpace.reinstallable.kind.cache', 'Cache')}
                </span>
                <span className="w-16 shrink-0 text-right tabular-nums">
                  {formatBytes(folder.sizeBytes)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {loading.length > 0 ? (
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <LoaderCircle className="size-3.5 animate-spin" />
          {t('workspaceSpace.reinstallable.checking', 'Checking {{count}} workspaces…', {
            count: loading.length,
            defaultValue_one: 'Checking {{count}} workspace…'
          })}
        </p>
      ) : null}
      {empty.length > 0 ? (
        <p className="text-muted-foreground">
          {t('workspaceSpace.reinstallable.nothingIn', 'Nothing to free in {{count}} workspaces.', {
            count: empty.length,
            defaultValue_one: 'Nothing to free in {{count}} workspace.'
          })}
        </p>
      ) : null}
      {skipped.length > 0 ? (
        <section aria-label={t('workspaceSpace.reinstallable.skippedTitle', 'Skipped')}>
          <h3 className="mb-1 font-medium text-muted-foreground">
            {t('workspaceSpace.reinstallable.skippedTitle', 'Skipped')}
          </h3>
          <ul className="flex flex-col gap-0.5 text-muted-foreground">
            {skipped.map((entry) => (
              <li key={entry.worktreeId} className="flex gap-2">
                <span className="min-w-0 flex-1 truncate">{entry.displayName}</span>
                <span className="shrink-0">{skipReasonLabel(entry.reason, t)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
