import { BellRing } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { openNextNeedsYou } from '@/components/needs-you/next-needs-you'
import type { CmdJQuickAction } from './quick-actions'

export function getNextNeedsYouQuickAction(): CmdJQuickAction {
  return {
    id: 'next-needs-you',
    kind: 'action',
    title: translate('needsYou.next.title', 'Next that needs you'),
    description: translate(
      'needsYou.next.description',
      'Open the oldest agent, item or request waiting on you, on any computer.'
    ),
    icon: BellRing,
    verbKeywords: [
      translate('needsYou.next.verbs.needsYou', 'needs you'),
      translate('needsYou.next.verbs.nextWaiting', 'next waiting'),
      translate('needsYou.next.verbs.nextQuestion', 'next question'),
      translate('needsYou.next.verbs.nextApproval', 'next approval')
    ],
    isAvailable: () => ({ available: true }),
    run: async () => {
      await openNextNeedsYou()
      return { status: 'ok' }
    }
  }
}
