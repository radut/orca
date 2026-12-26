import React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { cn } from '@/lib/class-names'
import { detectLanguage } from '../../../../../../shared/editor-language/editor-language-detect'
import type { GitBranchChangeEntry } from '../../../../../../shared/git/diff/git-diff-compare-types'
import type { BringChangesInPreview } from '../../../../../../shared/git/worktrees/bring-changes-in'
import type { Worktree } from '../../../../../../shared/worktree/types'

const STATUS_LETTER: Record<GitBranchChangeEntry['status'], string> = {
  added: 'A',
  modified: 'M',
  deleted: 'D',
  renamed: 'R',
  copied: 'C'
}

const STATUS_COLOR: Record<GitBranchChangeEntry['status'], string> = {
  added: 'text-[var(--git-decoration-added)]',
  modified: 'text-[var(--git-decoration-modified)]',
  deleted: 'text-[var(--git-decoration-deleted)]',
  renamed: 'text-[var(--git-decoration-renamed)]',
  copied: 'text-[var(--git-decoration-copied)]'
}

/** Each row opens the existing diff view: the main checkout's HEAD against what it would hold. */
export function BringChangesInFileList({
  worktree,
  preview,
  mainName
}: {
  worktree: Worktree
  preview: BringChangesInPreview
  mainName: string
}): React.JSX.Element {
  const t = useTranslate()
  const open = (entry: GitBranchChangeEntry): void => {
    if (!preview.previewCommit) {
      return
    }
    appStoreActions.openCommitDiff(
      worktree.id,
      worktree.path,
      entry,
      {
        commitOid: preview.previewCommit,
        parentOid: preview.mainHead,
        compareRef: preview.sourceBranch ?? worktree.displayName,
        baseRef: preview.mainBranch ?? mainName,
        subject: t('components.sidebar.bringChangesIn.diffSubject', 'Bring changes into {{main}}', {
          main: mainName
        })
      },
      detectLanguage(entry.path),
      {
        executionHostId: worktree.hostId,
        runtimeEnvironmentId: worktree.runtimeOwnerEnvironmentId
      }
    )
  }
  return (
    <ul
      className="max-h-64 overflow-y-auto scrollbar-sleek rounded-md border border-border"
      aria-label={t('components.sidebar.bringChangesIn.filesLabel', 'Changed files')}
    >
      {preview.files.map((entry) => (
        <li key={`${entry.oldPath ?? ''}\0${entry.path}`}>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-2 py-1 text-left text-xs hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
            onClick={() => open(entry)}
          >
            <span className={cn('w-3 shrink-0 font-mono', STATUS_COLOR[entry.status])}>
              {STATUS_LETTER[entry.status]}
            </span>
            <span className="min-w-0 flex-1 truncate font-mono">
              {entry.oldPath ? `${entry.oldPath} → ${entry.path}` : entry.path}
            </span>
            {entry.added !== undefined || entry.removed !== undefined ? (
              <span className="shrink-0 font-mono tabular-nums">
                <span className="text-[var(--git-decoration-added)]">+{entry.added ?? 0}</span>{' '}
                <span className="text-[var(--git-decoration-deleted)]">−{entry.removed ?? 0}</span>
              </span>
            ) : (
              <span className="shrink-0 text-muted-foreground">
                {t('components.sidebar.bringChangesIn.binary', 'binary')}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}
