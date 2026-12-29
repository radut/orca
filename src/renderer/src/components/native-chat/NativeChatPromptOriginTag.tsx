import { CalendarClock } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { useTranslate } from '@/i18n/use-translate'
import type { OrcaPromptOrigin } from '#shared/agent-session/prompt-origin/orca-prompt-origin'

/** "From automation Nightly triage" over a prompt Orca sent, so it never reads as the person's. */
export function NativeChatPromptOriginTag({
  origin
}: {
  origin: OrcaPromptOrigin
}): React.JSX.Element {
  const t = useTranslate()
  const label = origin.name
    ? t('components.native-chat.promptOrigin.automation', 'From automation {{name}}', {
        name: origin.name
      })
    : t('components.native-chat.promptOrigin.anAutomation', 'From an automation')
  return (
    <Badge variant="chatSender" title={label}>
      <CalendarClock className="size-3 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">{label}</span>
    </Badge>
  )
}
