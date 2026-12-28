import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import {
  changeAgentLoginSlots,
  useAgentLoginSlots
} from '../../../../runtime/provider-accounts/login-slots/agent-login-slots-client'
import { AgentLoginSlotRow } from './AgentLoginSlotRow'
import { AgentLoginManualList } from './AgentLoginManualList'
import { errorMessage } from '#shared/errors/error-message'

const CARD_AGENTS: ReadonlySet<string> = new Set(['claude', 'codex'])

/** Login switching for every agent whose login is one file on this host. */
export function AgentLoginSlotsSection({
  target,
  query
}: {
  target: RuntimeClientTarget
  query?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const { state } = useAgentLoginSlots(target)
  const [draft, setDraft] = useState<{ name: string; loginPath: string } | null>(null)
  // Hosts without login switching answer nothing; the section stays out of the way.
  if (!state || (query && !/login|switch|claude|codex|account/i.test(query))) {
    return null
  }
  return (
    <SettingsGroup
      title={t('agentLogins.title', 'Account switching')}
      description={t(
        'agentLogins.description',
        "Convert copies the selected account's sign-in over the agent's own sign-in file, and saves the agent's refreshed sign-in back to its account first. Chats move to the new account; terminals pick it up when the agent restarts. Convert back leaves the agent's file as it is."
      )}
    >
      {state.slots
        // Claude and Codex switch inside their own accounts cards.
        .filter((slot) => slot.loginPath !== null && !CARD_AGENTS.has(slot.agent))
        .map((slot) => (
          <AgentLoginSlotRow key={slot.agent} slot={slot} target={target} />
        ))}
      <AgentLoginManualList slots={state.slots.filter((slot) => slot.loginPath === null)} />
      <div className="py-3">
        {draft === null ? (
          <Button variant="ghost" size="xs" onClick={() => setDraft({ name: '', loginPath: '' })}>
            {t('agentLogins.addAgent', 'Add another agent by its sign-in file')}
          </Button>
        ) : (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void changeAgentLoginSlots(target, 'loginSlotsAddAgent', {
                name: draft.name.trim(),
                loginPath: draft.loginPath.trim()
              })
                .then(() => setDraft(null))
                .catch((cause: unknown) => toast.error(errorMessage(cause)))
            }}
          >
            <Input
              autoFocus
              value={draft.name}
              placeholder={t('agentLogins.agentName', 'Agent name')}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              className="h-7 w-40"
            />
            <Input
              value={draft.loginPath}
              placeholder={t('agentLogins.agentLoginPath', 'Full path of its sign-in file')}
              onChange={(event) => setDraft({ ...draft, loginPath: event.target.value })}
              variant="code"
              className="h-7 min-w-0 flex-1"
            />
            <Button
              type="submit"
              size="xs"
              disabled={!draft.name.trim() || !draft.loginPath.trim()}
            >
              {t('agentLogins.addAgentSubmit', 'Add')}
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setDraft(null)}>
              {t('agentLogins.cancel', 'Cancel')}
            </Button>
          </form>
        )}
      </div>
    </SettingsGroup>
  )
}
