// Saving the agents' own files can select another account (a running session refreshed the login of
// the account it started on, or a sign-in outside Orca): say so, since the person didn't pick it.
import { englishTranslate } from '../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'
import { agentLoginNotice } from './agent-login-notices'
import type { AgentLoginSlotService } from './agent-login-slot-service'

export async function reconcileAndNoticeReselects(slots: AgentLoginSlotService): Promise<void> {
  const before = new Map(
    Object.entries(slots.current().agents).map(([agent, record]) => [agent, record.activeLoginId])
  )
  await slots.reconcileAll()
  const surface = getRuntimeDesktopSurface()
  const translate = surface.translateNotification?.bind(surface) ?? englishTranslate
  for (const [agent, record] of Object.entries(slots.current().agents)) {
    const previous = before.get(agent)
    if (
      !record.adopted ||
      !previous ||
      !record.activeLoginId ||
      previous === record.activeLoginId
    ) {
      continue
    }
    const entry = (await slots.entries(agent, undefined, { usage: false })).find(
      (login) => login.id === record.activeLoginId
    )
    const name = slots.adapter(agent).name
    const account =
      entry?.label ||
      translate('agentLogins.notices.accountNumber', 'Account {{n}}', { n: entry?.ordinal ?? 1 })
    agentLoginNotice({
      id: `agent-logins:reselected:${agent}:${record.activeLoginId}:${record.switchedAt}`,
      title: translate('agentLogins.notices.switchedTitle', '{{agent}} now uses {{account}}', {
        agent: name,
        account
      }),
      body: translate(
        'agentLogins.notices.reselectedBody',
        "A running session or a sign-in outside Orca changed {{agent}}'s login, so Orca selected that account.",
        { agent: name }
      )
    })
  }
}
