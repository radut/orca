import { useState } from 'react'
import { KeyRound, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentLoginSlotView } from '../../../../../../shared/agent-logins/agent-login-slot-types'
import { Button } from '../../../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '../../../ui/dropdown-menu'
import { changeAgentLoginSlots } from './agent-login-slots-client'
import { agentLoginLabel, agentLoginUsageSummary } from './agent-login-slot-words'

/** A usage-limited chat of a converted agent with automatic switching off: pick the login to use,
 *  then the chat continues on it. */
export function AgentLoginUsageLimitPicker({
  slot,
  target,
  onSwitched
}: {
  slot: AgentLoginSlotView
  target: RuntimeClientTarget
  onSwitched: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const current = slot.logins.find((login) => login.id === slot.activeLoginId)
  const label = t('agentLogins.picker.title', 'Use another account')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} title={label} disabled={busy}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-72">
        <DropdownMenuLabel>
          {t('agentLogins.picker.heading', 'Usage ran out on {{account}}. Continue with:', {
            account: current ? agentLoginLabel(current, t) : slot.name
          })}
        </DropdownMenuLabel>
        {slot.logins.map((login) => {
          const active = login.id === slot.activeLoginId
          return (
            <DropdownMenuItem
              key={login.id}
              disabled={active || !login.signedIn}
              onSelect={() => {
                setBusy(true)
                void changeAgentLoginSlots(target, 'loginSlotsSwitch', {
                  agent: slot.agent,
                  loginId: login.id
                })
                  .then(onSwitched)
                  .catch((cause: unknown) =>
                    toast.error(cause instanceof Error ? cause.message : String(cause))
                  )
                  .finally(() => setBusy(false))
              }}
            >
              <div className="min-w-0">
                <p className="truncate text-xs">
                  {agentLoginLabel(login, t)}
                  {active ? ` · ${t('agentLogins.inUse', 'In use')}` : ''}
                </p>
                <p
                  className={
                    'exhaustedUntil' in login
                      ? 'truncate text-xs text-destructive'
                      : 'truncate text-xs text-muted-foreground'
                  }
                >
                  {agentLoginUsageSummary(login, t)}
                </p>
              </div>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
