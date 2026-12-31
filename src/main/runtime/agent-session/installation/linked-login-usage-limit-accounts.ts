import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import { linkedLoginSelection } from '../../../agent-logins/agent-login-selection-route'
import {
  linkedChatAccount,
  noteLinkedChatUsageLimit
} from '../../../agent-logins/agent-login-chat-account'
import {
  agentLoginWitness,
  getAgentLoginSlots,
  subscribeAgentLoginSwitches
} from '../../../agent-logins/agent-login-slot-registry'
import type { RateLimitService } from '../../../rate-limits/service/rate-limit-service'
import { agyUsageLimitAccounts } from '../../../antigravity/accounts/agy-usage-limit-accounts'
import { restartIdleAgyChats } from '../../rpc/methods/accounts/antigravity-chat-backend'
import type { usageLimitAccountSources } from './usage-limit-account-usage'

/** A converted agent's usage is the linked login's own reading, scoped to that login. */
export function linkedLoginAccountUsage(
  provider: 'claude' | 'codex',
  home: string,
  service: Pick<RateLimitService, 'usageReading' | 'requestUsageReading'>
) {
  const linked = linkedLoginSelection(provider)
  if (!linked) {
    return undefined
  }
  const read = () => {
    if (linkedLoginSelection(provider)?.accountId !== linked.accountId) {
      return null
    }
    const result = service.usageReading(provider)
    const owner = result?.usageMetadata?.readingAccount
    return owner?.runtime === 'host' && owner.accountId === linked.accountId ? result : null
  }
  return {
    scope: JSON.stringify([home, 'subscription', linked.accountId]),
    account: {
      key: JSON.stringify([home, linked.accountId]),
      read,
      refresh: (notWithinMs?: number) =>
        service.requestUsageReading(provider, notWithinMs === undefined ? {} : { notWithinMs })
    }
  }
}

/** agy's saved accounts and sign-in methods share one home, so a hold reads which one starts now;
 *  a converted agent's login link moving makes holds attribute again too. */
export function withSavedAccounts(
  sources: ReturnType<typeof usageLimitAccountSources>,
  readAntigravityChatAuth: () => unknown
) {
  const { witness, subscribeAccounts, ...accounts } = agyUsageLimitAccounts(
    readAntigravityChatAuth,
    { onDirectLoginChanged: () => restartIdleAgyChats({ runtime: 'host' }) }
  )
  return {
    ...sources,
    ...accounts,
    launchAccountId: (record: AgentSessionRecord) =>
      linkedChatAccount(record)?.accountId ?? accounts.launchAccountId(record),
    noteUsageLimit: async (
      record: AgentSessionRecord | null | undefined,
      id: string | undefined,
      limited: { resetsAt?: number; turnEndedAt?: number }
    ) => {
      if (record && id) {
        await noteLinkedChatUsageLimit(
          getAgentLoginSlots(),
          record,
          id,
          limited.resetsAt,
          limited.turnEndedAt
        )
      }
    },
    subscribeAccounts: (changed: () => void) => {
      const stops = [subscribeAccounts(changed), subscribeAgentLoginSwitches(changed)]
      return () => stops.forEach((stop) => stop())
    },
    accountWitness: (provider: string) =>
      sources.accountWitness(provider) + witness(provider) + agentLoginWitness(provider)
  }
}
