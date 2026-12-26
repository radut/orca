import { useAppStore } from '@/store/index'
import type { AccountRestartAgent } from '@/store/terminals/terminal-contracts'
import { makePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import type { AccountRestartPane } from './agent-account-restart-startup'

export function paneStillRunsAgent(agent: AccountRestartAgent, args: AccountRestartPane): boolean {
  const state = useAppStore.getState()
  const paneKey = makePaneKey(args.tabId, args.leafId)
  const entry = state.agentStatusByPaneKey.get(paneKey)
  const foreground = state.paneForegroundAgentByPaneKey[paneKey]
  if (foreground?.shellForeground || (foreground?.agent && foreground.agent !== agent)) {
    return false
  }
  if (entry) {
    return entry.agentType === agent
  }
  const tab = state.tabsByWorktree[args.worktreeId]?.find(
    (candidate) => candidate.id === args.tabId
  )
  return foreground?.agent === agent || tab?.launchAgent === agent
}
