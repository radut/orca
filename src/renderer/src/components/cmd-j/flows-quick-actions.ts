import { Workflow } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { appStoreActions } from '@/store/actions'
import { requestNewFlow } from '@/lib/flows/new-flow-request'
import type { CmdJQuickAction } from './quick-actions'

function openFlowsTab(): void {
  appStoreActions.setAutomationsPageLocationRequest({ page: 'flows' })
  appStoreActions.openAutomationsPage()
}

export function getFlowsQuickActions(): CmdJQuickAction[] {
  const keywords = [
    translate('flows.palette.verbs.flow', 'flow'),
    translate('flows.palette.verbs.chain', 'chain of agents'),
    translate('flows.palette.verbs.pipeline', 'pipeline')
  ]
  return [
    {
      id: 'open-flows',
      kind: 'action',
      title: translate('flows.palette.openTitle', 'Open flows'),
      description: translate(
        'flows.palette.openDescription',
        'Saved chains of agent steps, with their runs.'
      ),
      icon: Workflow,
      verbKeywords: keywords,
      isAvailable: () => ({ available: true }),
      run: async () => {
        openFlowsTab()
        return { status: 'ok' }
      }
    },
    {
      id: 'new-flow',
      kind: 'action',
      title: translate('flows.palette.newTitle', 'New flow'),
      description: translate(
        'flows.palette.newDescription',
        'Describe a chain of agents in words and save it as steps.'
      ),
      icon: Workflow,
      verbKeywords: keywords,
      isAvailable: () => ({ available: true }),
      run: async () => {
        requestNewFlow()
        openFlowsTab()
        return { status: 'ok' }
      }
    }
  ]
}
