// What the account lists show once an agent is converted: its System default is the link to the
// selected account, so that saved account reads as active and System default has no row of its own.
// Display only: switch bookkeeping keeps reading the services' own state.
import { getAgentLoginSlots } from './agent-login-slot-registry'

type AccountList = {
  accounts: readonly { id: string }[]
  activeAccountId: string | null
  activeAccountIdsByRuntime?: { host: string | null; wsl: Record<string, string | null> }
}

export function withLinkedAccountView<T extends AccountList>(
  agent: 'claude' | 'codex',
  state: T
): T & { systemDefaultLinked?: true } {
  const record = getAgentLoginSlots()?.current().agents[agent]
  const active = record?.adopted ? record.activeLoginId : null
  if (!record?.adopted) {
    return state
  }
  // Converted: the link is System default. A saved account it points at reads as active; one kept
  // only by the switching record shows in the card's own rows.
  if (!active || !state.accounts.some((account) => account.id === active)) {
    return { ...state, systemDefaultLinked: true }
  }
  return {
    ...state,
    activeAccountId: active,
    ...(state.activeAccountIdsByRuntime
      ? { activeAccountIdsByRuntime: { ...state.activeAccountIdsByRuntime, host: active } }
      : {}),
    systemDefaultLinked: true
  }
}
