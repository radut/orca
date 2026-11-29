import { useTranslate } from '@/i18n/use-translate'
import type { AgentLoginSlotView } from '../../../../../../shared/agent-logins/agent-login-slot-types'
import { agentLoginUnsupportedText } from './agent-login-slot-words'

/** Agents a file link can't switch, each with why; they change login by signing in again. */
export function AgentLoginManualList({
  slots
}: {
  slots: readonly AgentLoginSlotView[]
}): React.JSX.Element | null {
  const t = useTranslate()
  if (slots.length === 0) {
    return null
  }
  return (
    <div data-settings-row="" className="space-y-1.5 py-3">
      <p className="text-xs font-medium">
        {t('agentLogins.manualTitle', 'Switched by signing in again')}
      </p>
      <ul className="space-y-1">
        {slots.map((slot) => (
          <li key={slot.agent} className="flex gap-2 text-xs">
            <span className="w-36 shrink-0 truncate">{slot.name}</span>
            <span className="min-w-0 text-muted-foreground">
              {agentLoginUnsupportedText(slot, t)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
