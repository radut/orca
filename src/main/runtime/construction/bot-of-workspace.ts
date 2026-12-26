import { worktreesUnderHomes } from '../../bots/work/bot-handed-workspaces'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'

/** The bot whose home a worktree is, or whose home it sits under (its agents work for that bot). */
export function botOfWorkspace(
  bots: readonly { id: string; folderWorkspaceId: string }[],
  readLineage: () => Parameters<typeof worktreesUnderHomes>[0],
  worktreeId: string
): string | null {
  const homes = new Map<string, string>(
    bots.map((bot) => [folderWorkspaceKey(bot.folderWorkspaceId), bot.id])
  )
  const home = homes.get(worktreeId)
  if (home) {
    return home
  }
  const handed = worktreesUnderHomes(readLineage(), [...homes.keys()])
  for (const [homeKey, ids] of handed) {
    if (ids.has(worktreeId)) {
      return homes.get(homeKey) ?? null
    }
  }
  return null
}
