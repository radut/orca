import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'
import { resolveHostOwnedSetting } from '../../../../shared/settings/host-owned-settings'
import type { RuntimeHost } from '../../construction/runtime-host-contract'
import type { RuntimeOrchestration } from '../../orchestration/runtime-orchestration-contract'
import type { UsageLimitHandOff } from './usage-limit-hand-off'

/** Opt-in provider failover, loaded on the first chat status that could need it. */
export function usageLimitHandOffObserver(
  host: Pick<RuntimeHost, 'service' | 'requireStore' | 'accounts'>,
  orchestration: Pick<RuntimeOrchestration, 'getExistingOrchestrationDb'>
): (summary: AgentSessionStatusSummary) => void {
  let handOff: Promise<UsageLimitHandOff> | undefined
  return (summary) => {
    const listed = resolveHostOwnedSetting(
      host.requireStore().getSettings(),
      'nativeChatUsageLimitHandOffAgents'
    )
    if (!handOff && (!summary.usageLimitContinue || listed.length === 0)) {
      return
    }
    handOff ??= import('./usage-limit-hand-off').then(
      ({ UsageLimitHandOff }) =>
        new UsageLimitHandOff({
          runtime: host.service,
          settings: () => host.requireStore().getSettings(),
          rateLimits: async () => (await host.accounts.usageRateLimits()?.getState()) ?? null,
          orchestrationDb: () => orchestration.getExistingOrchestrationDb()
        })
    )
    void handOff.then((observer) => observer.observe(summary))
  }
}
