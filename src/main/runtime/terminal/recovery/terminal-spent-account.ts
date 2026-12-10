import type { AutomaticSwitchAdapter } from '../../../providers/accounts/automatic-switch-adapter'
import { hostCooldownAccountKey } from '../../../providers/accounts/next-account-resolution'

export const isAccountSpent = (
  adapter: AutomaticSwitchAdapter,
  accountId: string | null,
  cooldowns: Readonly<Record<string, number>> | undefined,
  now: number
): boolean =>
  adapter.terminal?.isAccountSpent
    ? adapter.terminal.isAccountSpent(accountId, cooldowns, now)
    : (adapter.provider === 'claude' || adapter.provider === 'codex') &&
      (cooldowns?.[hostCooldownAccountKey(adapter.provider, accountId)] ?? 0) > now
