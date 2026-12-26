import { LayoutGrid } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import type { CmdJQuickAction } from './quick-actions'
import { getNextNeedsYouQuickAction } from './next-needs-you-quick-action'

export { getFlowsQuickActions } from './flows-quick-actions'

export function getAgentWallQuickAction(): CmdJQuickAction {
  return {
    id: 'open-agent-wall',
    kind: 'action',
    title: translate('agentWall.palette.title', 'Open agent wall'),
    description: translate(
      'agentWall.palette.description',
      'See every agent chat as a tile, those that need you first.'
    ),
    icon: LayoutGrid,
    verbKeywords: [
      translate('agentWall.palette.verbs.agentWall', 'agent wall'),
      translate('agentWall.palette.verbs.allAgents', 'all agents'),
      translate('agentWall.palette.verbs.allChats', 'all chats')
    ],
    isAvailable: () => ({ available: true }),
    run: async () => {
      useAppStore.getState().openAgentWallPage()
      return { status: 'ok' }
    }
  }
}

/** The palette's agent actions: step to the next one waiting, or see them all. */
export function getAgentQuickActions(): CmdJQuickAction[] {
  return [getNextNeedsYouQuickAction(), getAgentWallQuickAction()]
}
