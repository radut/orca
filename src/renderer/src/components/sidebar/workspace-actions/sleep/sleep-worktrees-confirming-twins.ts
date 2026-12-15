import type { AppState } from '@/store/types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { runSleepWorktrees } from './sleep-worktree-flow'
import { collectTwinHostsAlsoSlept } from './sleep-twin-confirmation'

/** Sleep workspaces from a menu; asks first when a twin's copies on other hosts would sleep too. */
export function sleepWorktreesConfirmingTwins(
  state: AppState,
  worktrees: readonly Worktree[]
): 'confirming' | 'sleeping' {
  const worktreeIds = worktrees.map((worktree) => worktree.id)
  // Why confirm: a twin's copies share one id, so this also sleeps copies the user didn't pick.
  const hostIds = collectTwinHostsAlsoSlept(state, worktrees)
  if (hostIds.length > 0) {
    state.openModal('confirm-sleep-twin', { worktreeIds, hostIds })
    return 'confirming'
  }
  // Why delay: let the closing menu return focus before sleep tears panes down.
  window.setTimeout(() => void runSleepWorktrees(worktreeIds), 50)
  return 'sleeping'
}
