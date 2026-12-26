import type { Translate } from '@/i18n/use-translate'
import type { BringChangesInBlocker } from '../../../../../../shared/git/worktrees/bring-changes-in'

export type BlockerCopy = { message: string; paths: string[] }

export function blockerCopy(
  t: Translate,
  blocker: BringChangesInBlocker,
  main: string
): BlockerCopy {
  switch (blocker.kind) {
    case 'main-operation':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedOperation',
          '{{main}} is in the middle of a {{operation}}. Finish or abort it there first.',
          { main, operation: operationName(t, blocker.operation) }
        ),
        paths: []
      }
    case 'main-files-in-the-way':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedFilesInTheWay',
          '{{main}} has its own uncommitted changes or new files at these paths. Commit, move or discard them there first:',
          { main }
        ),
        paths: blocker.paths
      }
    case 'conflicts':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedConflicts',
          'These files changed in both places and would conflict. Update this workspace from {{main}} first:',
          { main }
        ),
        paths: blocker.paths
      }
    case 'task-unresolved':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedTaskUnresolved',
          'This workspace has unresolved conflicts. Resolve them first:'
        ),
        paths: blocker.paths
      }
    case 'task-operation':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedTaskOperation',
          'This workspace is in the middle of a merge, rebase or similar. Finish it first.'
        ),
        paths: []
      }
    case 'main-unborn':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedMainUnborn',
          '{{main}} has no commits yet.',
          { main }
        ),
        paths: []
      }
    case 'unrelated-histories':
      return {
        message: t(
          'components.sidebar.bringChangesIn.blockedUnrelated',
          'This workspace and {{main}} share no history.',
          { main }
        ),
        paths: []
      }
  }
}

function operationName(
  t: Translate,
  operation: Extract<BringChangesInBlocker, { kind: 'main-operation' }>['operation']
): string {
  switch (operation) {
    case 'merge':
      return t('components.sidebar.bringChangesIn.operationMerge', 'merge')
    case 'rebase':
      return t('components.sidebar.bringChangesIn.operationRebase', 'rebase')
    case 'cherry-pick':
      return t('components.sidebar.bringChangesIn.operationCherryPick', 'cherry-pick')
    case 'revert':
      return t('components.sidebar.bringChangesIn.operationRevert', 'revert')
    case 'bisect':
      return t('components.sidebar.bringChangesIn.operationBisect', 'bisect')
  }
}
