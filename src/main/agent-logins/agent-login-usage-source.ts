import { dirname } from 'node:path'
import { liveLoginDigest } from './agent-login-live-file'
import type { AgentLoginSlotService } from './agent-login-slot-service'
import type { UsageReadingAccount } from '../../shared/agent-usage/rate-limits/rate-limit-types'

type LinkedUsageSource =
  | { kind: 'ready'; home: string; account: UsageReadingAccount }
  | { kind: 'unavailable' }
  | { kind: 'unconverted' }

export async function resolveLinkedLoginUsageSource(
  service: AgentLoginSlotService | null,
  agent: 'claude' | 'codex'
): Promise<LinkedUsageSource> {
  if (!service) {
    return { kind: 'unconverted' }
  }
  const state = await service.read()
  const record = state.agents[agent]
  if (!record?.adopted) {
    return { kind: 'unconverted' }
  }
  const login = record.activeLoginId
    ? (await service.entries(agent, state, { usage: false })).find(
        (entry) => entry.id === record.activeLoginId && entry.signedIn
      )
    : undefined
  if (!login) {
    return { kind: 'unavailable' }
  }
  // The copy is current only once Orca has saved what the agent last wrote.
  const live = await liveLoginDigest(service.loginPath(agent, state)).catch(() => null)
  if (!live || live !== record.liveDigest) {
    return { kind: 'unavailable' }
  }
  // Read the target's own file so a concurrent retarget cannot change the account being polled.
  return {
    kind: 'ready',
    home: dirname(login.loginFile),
    account: { accountId: login.id, runtime: 'host', wslDistro: null }
  }
}
