import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Label } from '../../../ui/label'
import { Switch } from '../../../ui/switch'
import {
  changeAgentLoginSlots,
  useAgentLoginSlots,
  type LoginSlotsMethod
} from '../../../../runtime/provider-accounts/login-slots/agent-login-slots-client'
import {
  agentLoginLabel,
  agentLoginReachText,
  agentLoginUsageSummary
} from './agent-login-slot-words'
import { errorMessage } from '#shared/errors/error-message'

/** Inside the Claude or Codex accounts card: Convert before, and after it the accounts kept only
 *  here (not saved ones), automatic switching and Convert back. The card's rows switch. */
export function AgentLoginCardControls({
  agent,
  target,
  savedAccountIds
}: {
  agent: 'claude' | 'codex'
  target: RuntimeClientTarget
  savedAccountIds: readonly string[]
}): React.JSX.Element | null {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const slot = useAgentLoginSlots(target).state?.slots.find((entry) => entry.agent === agent)
  if (!slot || slot.unsupported) {
    return null
  }
  const run = (method: LoginSlotsMethod, params: Record<string, unknown> = {}): void => {
    setBusy(true)
    void changeAgentLoginSlots(target, method, { agent, ...params })
      .catch((cause: unknown) => toast.error(errorMessage(cause)))
      .finally(() => setBusy(false))
  }
  if (!slot.adopted) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-dashed border-border/70 px-3 py-2.5">
        <p className="text-xs text-muted-foreground">
          {agent === 'claude'
            ? t(
                'agentLogins.cardConvertClaude',
                'Chats move to the selected account, and running terminals use it from their next request. The account Claude Code shows refreshes when it restarts.'
              )
            : t(
                'agentLogins.cardConvert',
                'Chats move to the selected account; terminals pick it up when the agent restarts.'
              )}
        </p>
        <Button
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => run('loginSlotsConvert')}
        >
          {t('agentLogins.convert', 'Convert')}
        </Button>
      </div>
    )
  }
  const kept = slot.logins.filter((login) => !savedAccountIds.includes(login.id))
  return (
    <div className="space-y-2">
      {kept.map((login) => {
        const active = login.id === slot.activeLoginId
        return (
          <button
            key={login.id}
            type="button"
            disabled={busy || active || !login.signedIn}
            onClick={() => run('loginSlotsSwitch', { loginId: login.id })}
            className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left ${
              active ? 'border-foreground/20 bg-accent/15' : 'border-border/70 hover:bg-accent/8'
            } disabled:cursor-default`}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{agentLoginLabel(login, t)}</p>
              <p className="truncate text-xs text-muted-foreground">
                {agentLoginUsageSummary(login, t)}
              </p>
            </div>
            {active ? <Badge variant="outline">{t('agentLogins.active', 'Active')}</Badge> : null}
          </button>
        )
      })}
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`agent-login-card-auto-${agent}`} variant="settings">
          {t(
            'agentLogins.autoSwitch',
            'Change account when usage runs out, and continue stopped work'
          )}
        </Label>
        <Switch
          id={`agent-login-card-auto-${agent}`}
          checked={slot.autoSwitch}
          disabled={busy}
          onCheckedChange={(enabled) => run('loginSlotsAutoSwitch', { enabled })}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{agentLoginReachText(slot, t)}</p>
        <Button variant="ghost" size="xs" disabled={busy} onClick={() => run('loginSlotsRevert')}>
          {t('agentLogins.convertBack', 'Convert back')}
        </Button>
      </div>
    </div>
  )
}
