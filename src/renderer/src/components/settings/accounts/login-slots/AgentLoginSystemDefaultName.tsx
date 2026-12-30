import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { useAgentLoginSlots } from '../../../../runtime/provider-accounts/login-slots/agent-login-slots-client'
import { agentLoginLabel } from './agent-login-slot-words'

/** A converted agent's System default is the link, so it reads as the login the link points at. */
export function AgentLoginSystemDefaultName({
  agent,
  target,
  fallback
}: {
  agent: string
  target: RuntimeClientTarget
  fallback: string
}): React.JSX.Element {
  const t = useTranslate()
  const slot = useAgentLoginSlots(target, { poll: false }).state?.slots.find(
    (entry) => entry.agent === agent
  )
  const login = slot?.adopted
    ? slot.logins.find((entry) => entry.id === slot.activeLoginId)
    : undefined
  return (
    <>
      {login
        ? t('agentLogins.systemDefaultLinked', 'System default — {{account}}', {
            account: agentLoginLabel(login, t)
          })
        : fallback}
    </>
  )
}
