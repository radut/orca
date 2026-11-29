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
  if (!active || !state.accounts.some((account) => account.id === active)) {
    return state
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
