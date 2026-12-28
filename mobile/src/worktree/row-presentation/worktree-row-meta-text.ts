import type { Worktree } from '../workspace-list/workspace-list-types'

/** The meta lane's text: a bot line's status, a folder's note or path, else the branch. */
export function worktreeRowMetaText(
  item: Pick<Worktree, 'workspaceKind' | 'comment' | 'path' | 'branch'>,
  botStatusLine: string | undefined,
  folderLabel: () => string
): string {
  if (botStatusLine !== undefined) {
    return botStatusLine
  }
  return item.workspaceKind === 'folder-workspace'
    ? item.comment?.trim() || item.path || folderLabel()
    : item.branch.replace(/^refs\/heads\//, '')
}
