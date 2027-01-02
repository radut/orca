import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentLoginSlotView } from '#shared/agent-logins/agent-login-slot-types'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Label } from '../../../ui/label'
import { Switch } from '../../../ui/switch'
import {
  changeAgentLoginSlots,
  type LoginSlotsMethod
} from '../../../../runtime/provider-accounts/login-slots/agent-login-slots-client'
import {
  agentLoginLabel,
  agentLoginReachText,
  agentLoginUnsupportedText,
  agentLoginUsageSummary
} from './agent-login-slot-words'
import { errorMessage } from '#shared/errors/error-message'

type Props = { slot: AgentLoginSlotView; target: RuntimeClientTarget }

/** One agent: Convert / Convert back, automatic switching, and its logins to switch between. */
export function AgentLoginSlotRow({ slot, target }: Props): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const [newLabel, setNewLabel] = useState<string | null>(null)
  const unsupported = agentLoginUnsupportedText(slot, t)

  async function run(
    method: LoginSlotsMethod,
    params: Record<string, unknown> = {}
  ): Promise<boolean> {
    setBusy(true)
    const ok = await changeAgentLoginSlots(target, method, { agent: slot.agent, ...params }).then(
      () => true,
      (cause: unknown) => {
        toast.error(errorMessage(cause))
        return false
      }
    )
    setBusy(false)
    return ok
  }

  return (
    <div data-settings-row="" className="space-y-2 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{slot.name}</span>
            {slot.adopted ? (
              <Badge variant="secondary">{t('agentLogins.converted', 'Switchable')}</Badge>
            ) : null}
          </div>
          {slot.loginPath ? (
            <p className="truncate font-mono text-xs text-muted-foreground">{slot.loginPath}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {slot.adopted ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() => void run('loginSlotsRevert')}
            >
              {t('agentLogins.convertBack', 'Convert back')}
            </Button>
          ) : (
            <Button
              variant="outline"
              size="xs"
              disabled={busy || unsupported !== null}
              onClick={() => void run('loginSlotsConvert')}
            >
              {t('agentLogins.convert', 'Convert')}
            </Button>
          )}
          {slot.custom && !slot.adopted ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={busy}
              onClick={() => void run('loginSlotsRemoveAgent')}
            >
              {t('agentLogins.removeAgent', 'Remove')}
            </Button>
          ) : null}
        </div>
      </div>
      {unsupported ? <p className="text-xs text-muted-foreground">{unsupported}</p> : null}
      {slot.adopted ? (
        <>
          <p className="text-xs text-muted-foreground">{agentLoginReachText(slot, t)}</p>
          {slot.allExhaustedUntil !== undefined ? (
            <p role="status" className="text-xs text-destructive">
              {t(
                'agentLogins.allExhausted',
                'Every account has used up its usage; Orca changes account when one has usage again.'
              )}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={`agent-login-auto-${slot.agent}`} variant="settings">
              {t(
                'agentLogins.autoSwitch',
                'Change account when usage runs out, and continue stopped work'
              )}
            </Label>
            <Switch
              id={`agent-login-auto-${slot.agent}`}
              checked={slot.autoSwitch}
              disabled={busy}
              onCheckedChange={(enabled) => void run('loginSlotsAutoSwitch', { enabled })}
            />
          </div>
          <ul className="space-y-1">
            {slot.logins.map((login) => {
              const active = login.id === slot.activeLoginId
              return (
                <li
                  key={login.id}
                  className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-accent/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs">{agentLoginLabel(login, t)}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {agentLoginUsageSummary(login, t)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {active ? (
                      <Badge variant="secondary">{t('agentLogins.inUse', 'In use')}</Badge>
                    ) : (
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={busy}
                        onClick={() => void run('loginSlotsSwitch', { loginId: login.id })}
                      >
                        {t('agentLogins.use', 'Use')}
                      </Button>
                    )}
                    {login.source === 'added' && !active ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        disabled={busy}
                        onClick={() => void run('loginSlotsRemove', { loginId: login.id })}
                      >
                        {t('agentLogins.removeLogin', 'Remove')}
                      </Button>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
          {newLabel === null ? (
            <Button variant="ghost" size="xs" disabled={busy} onClick={() => setNewLabel('')}>
              {t('agentLogins.addLogin', 'Add an account')}
            </Button>
          ) : (
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                void run('loginSlotsAdd', { label: newLabel.trim() }).then((done) => {
                  if (done) {
                    setNewLabel(null)
                    toast.message(
                      t(
                        'agentLogins.addLoginNext',
                        'Now sign in to {{agent}} as usual; Orca keeps that account here.',
                        {
                          agent: slot.name
                        }
                      )
                    )
                  }
                })
              }}
            >
              <Input
                autoFocus
                value={newLabel}
                placeholder={t('agentLogins.addLoginName', 'Name for this account')}
                onChange={(event) => setNewLabel(event.target.value)}
                className="h-7"
              />
              <Button type="submit" size="xs" disabled={busy || newLabel.trim() === ''}>
                {t('agentLogins.addLoginSubmit', 'Add')}
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={() => setNewLabel(null)}>
                {t('agentLogins.cancel', 'Cancel')}
              </Button>
            </form>
          )}
        </>
      ) : null}
    </div>
  )
}
