import React from 'react'
import { GitMerge } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useWorktreesForRepo } from '@/store/slices/worktrees/listing/use-worktree-catalog'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { bringChangesInMainCheckout, mainCheckoutName } from './bring-changes-in-eligibility'

/** "Bring changes into <main folder>": hidden for the main checkout itself, folders and SSH checkouts. */
export function BringChangesInMenuItem({
  worktree,
  disabled
}: {
  worktree: Worktree
  disabled?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const repo = useAppStoreKey('repos', (repos) => repos.find((r) => r.id === worktree.repoId))
  const main = bringChangesInMainCheckout(worktree, repo, useWorktreesForRepo(worktree.repoId))
  if (!main) {
    return null
  }
  return (
    <DropdownMenuItem
      disabled={disabled}
      onSelect={() =>
        appStoreActions.openModal('bring-changes-in', {
          worktreeId: worktree.id,
          repoId: worktree.repoId,
          hostId: worktree.hostId ?? null
        })
      }
    >
      <GitMerge className="size-3.5" />
      {t('components.sidebar.bringChangesIn.menu', 'Bring Changes into {{main}}…', {
        main: mainCheckoutName(main)
      })}
    </DropdownMenuItem>
  )
}

/** The same item for the active workspace, as Source Control's overflow menu shows it. */
export function ActiveWorkspaceBringChangesInMenuItem(): React.JSX.Element | null {
  const worktreeId = useAppStoreKey('activeWorktreeId')
  const repoId = useAppStoreKey('activeRepoId')
  const hostId = useAppStoreKey('activeWorkspaceExecutionHostId')
  const worktree = useWorktreesForRepo(repoId).find(
    (candidate) => candidate.id === worktreeId && (!hostId || (candidate.hostId ?? null) === hostId)
  )
  return worktree ? <BringChangesInMenuItem worktree={worktree} /> : null
}
