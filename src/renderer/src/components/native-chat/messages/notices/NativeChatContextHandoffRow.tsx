import { ArrowRightLeft } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { formatContextTokenCount } from '../../../../../../shared/native-chat/native-chat-context-usage-summary'
import type { NativeChatNoticeLook } from '../../../../../../shared/native-chat/transcript/notices/native-chat-notice'
import { NativeChatDetailsDisclosure } from '../diagnostics/NativeChatProviderDetails'

type ContextHandoffLook = Extract<NativeChatNoticeLook, { kind: 'context-handoff' }>

/** What the first turn after a harness switch carried; opens to the exact text the new agent read. */
export function NativeChatContextHandoffRow({
  look
}: {
  look: ContextHandoffLook
}): React.JSX.Element {
  const t = useTranslate()
  const summary = t(
    'components.native-chat.notices.contextHandoff',
    'Context handed off from {{from}} ({{count}} turns, ~{{tokens}} tokens)',
    {
      from: structuredAgentLabel(look.fromAgent),
      count: look.turns,
      tokens: formatContextTokenCount(look.tokens),
      defaultValue_one: 'Context handed off from {{from}} ({{count}} turn, ~{{tokens}} tokens)'
    }
  )
  const notes = [
    look.omittedTurns > 0
      ? t(
          'components.native-chat.notices.contextHandoffOmitted',
          '{{count}} earlier turns left out',
          { count: look.omittedTurns, defaultValue_one: '{{count}} earlier turn left out' }
        )
      : null,
    look.fullRecord
      ? t('components.native-chat.notices.contextHandoffFullRecord', 'Full chat shared as a file')
      : null
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div data-native-chat-context-handoff="true">
      <NativeChatDetailsDisclosure
        summary={summary}
        lead={<ArrowRightLeft aria-hidden="true" className="size-3.5 shrink-0" />}
      >
        {notes ? `${notes}\n\n${look.text}` : look.text}
      </NativeChatDetailsDisclosure>
    </div>
  )
}
