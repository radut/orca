import { randomUUID } from 'node:crypto'
import type { AgentSessionStatusSummary } from '../../../../shared/agent-session/agent-session-wire'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { RateLimitState } from '../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { isTuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent-config'
import { tuiAgentDisplayName } from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import { rateLimitSpentUntil } from '../../../../shared/agent-usage/rate-limits/rate-limit-spent-windows'
import { buildAgentSessionContinuationPrompt } from '../../../../shared/agent-session/conversation-context/agent-session-continuation'
import { createStructuredAgentSessionOperationId } from '../../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { resolveHostOwnedSetting } from '../../../../shared/settings/host-owned-settings'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/orca-session-address-prefix'
import { getStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { detectInstalledAgents } from '../../../preflight/installed-agent-detection'
import {
  prepareAgentCreationCard,
  startedAgentSender
} from '../../orchestration/workers/launch/worker-start-card'
import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import { workerDockSourceOfSession } from '../../orchestration/dock/worker-dock-source'
import { launchAgentOnHost } from '../../rpc/methods/agent-launch/agent-launch'
import {
  UsageLimitHandOffClaims,
  usageLimitHandOffWindow,
  type UsageLimitHandOffWindow
} from './usage-limit-hand-off-window'

type UsageLimitHandOffDeps = {
  runtime: OrcaRuntimeService
  settings: () => Partial<Pick<GlobalSettings, 'disabledTuiAgents' | 'agentCmdOverrides'>>
  rateLimits: () => Promise<RateLimitState | null>
  orchestrationDb: () => OrchestrationDb | null
}

// The agents whose own usage this host polls, by the reading that holds it.
type ReadingKey =
  | 'claude'
  | 'codex'
  | 'gemini'
  | 'grok'
  | 'kimi'
  | 'antigravity'
  | 'cursor'
  | 'copilot'
  | 'muse'
const RATE_LIMIT_KEY: Partial<Record<TuiAgent, ReadingKey>> = {
  claude: 'claude',
  codex: 'codex',
  gemini: 'gemini',
  grok: 'grok',
  kimi: 'kimi',
  antigravity: 'antigravity',
  cursor: 'cursor',
  copilot: 'copilot',
  muse: 'muse'
}

const HAND_OFF_CALLER = { kind: 'local-cli' } as const

/** Opt-in provider failover: a chat this host runs that waits on a usage limit (no saved account
 *  can take it) starts the usual hand-off in the first listed agent that is installed and has room. */
export class UsageLimitHandOff {
  private readonly claims = new UsageLimitHandOffClaims()
  // Chats on this host now waiting on a limit, by agent: that agent has no room either.
  private readonly waiting = new Map<string, string>()

  constructor(private readonly deps: UsageLimitHandOffDeps) {}

  observe(summary: AgentSessionStatusSummary): void {
    const now = Date.now()
    if (!summary.usageLimitContinue || summary.usageLimitContinue.resetsAt <= now) {
      this.waiting.delete(summary.sessionId)
      return
    }
    this.waiting.set(summary.sessionId, summary.agent)
    const order = this.order(summary.agent)
    if (
      order.length === 0 ||
      summary.botLatestRequest !== undefined ||
      summary.keepRunningOnClose
    ) {
      return
    }
    const host = getStructuredAgentSessionHost()
    const record = host?.deps.store.getConversation(summary.sessionId)
    const window = record && usageLimitHandOffWindow(summary, record.usageLimitContinueCancel, now)
    if (
      !host ||
      !record ||
      !window ||
      record.location.executionHostId !== LOCAL_EXECUTION_HOST_ID ||
      // A supervised worker's stop goes to its coordinator, never to another agent.
      this.deps
        .orchestrationDb()
        ?.workerDockSources.read(workerDockSourceOfSession(summary.sessionId)) !== undefined ||
      !this.claims.claim(summary.sessionId, window)
    ) {
      return
    }
    void this.handOff(summary, window, order).catch((error: unknown) =>
      console.warn('[usage-limit-hand-off] handing the chat to another agent failed', error)
    )
  }

  private order(source: string): TuiAgent[] {
    const listed = resolveHostOwnedSetting(
      this.deps.settings(),
      'nativeChatUsageLimitHandOffAgents'
    )
    return [...new Set(listed)].filter(
      (agent): agent is TuiAgent => isTuiAgent(agent) && agent !== source
    )
  }

  private async pick(order: readonly TuiAgent[], wslDistro: string | null) {
    const settings = this.deps.settings()
    const installed = new Set(
      await detectInstalledAgents(wslDistro ? { wslDistro } : undefined, {
        disabledTuiAgents: settings.disabledTuiAgents,
        agentCmdOverrides: settings.agentCmdOverrides,
        useCachedPathOnly: true
      })
    )
    const limits = await this.deps.rateLimits().catch(() => null)
    const now = Date.now()
    const waiting = new Set(this.waiting.values())
    return order.find((agent) => {
      const key = RATE_LIMIT_KEY[agent]
      const reading = key && limits ? limits[key] : null
      const spentUntil = reading ? rateLimitSpentUntil(reading) : undefined
      const spent = spentUntil === null || (spentUntil !== undefined && spentUntil > now)
      return installed.has(agent) && !waiting.has(agent) && !spent
    })
  }

  private async handOff(
    summary: AgentSessionStatusSummary,
    window: UsageLimitHandOffWindow,
    order: readonly TuiAgent[]
  ): Promise<void> {
    const host = getStructuredAgentSessionHost()
    const record = host?.deps.store.getConversation(summary.sessionId)
    if (!host || !record) {
      return
    }
    const { sessionId } = summary
    const { workspaceId, wslDistro } = record.location
    const target = await this.pick(order, wslDistro)
    const epoch = target ? await host.deps.journalDatabase.sessionEpoch(sessionId) : null
    if (!target || !epoch) {
      return
    }
    const context = await host.continuationContext({
      sessionId,
      workspaceId,
      expectedCursor: { epoch, sequence: 0 }
    })
    const prompt =
      context.status === 'current' &&
      buildAgentSessionContinuationPrompt(
        {
          sourceKind: 'chat',
          sourceAgent: isTuiAgent(summary.agent) ? summary.agent : target,
          sourceTitle: summary.conversationName,
          sourceWorkingDirectory: record.launchDirectory,
          transcriptPath: context.transcriptPath,
          capturedText: context.capturedText ?? ''
        },
        'focused'
      )
    if (!prompt) {
      return
    }
    // Turned off first, so a restart can't hand this stop off again or also continue it at the reset.
    const cut = { sessionId, turnItemId: window.turnItemId, resetsAt: window.resetsAt }
    await host.usageLimitContinue.cancel(cut)
    if (
      host.deps.store.getConversation(sessionId)?.usageLimitContinueCancel?.turnItemId !==
      cut.turnItemId
    ) {
      return
    }
    const operationId = createStructuredAgentSessionOperationId(randomUUID)
    const card = prepareAgentCreationCard(sessionId)
    let launched
    try {
      launched = await launchAgentOnHost(
        {
          agent: target,
          operationId,
          surface: 'chat',
          presentation: 'background',
          prompt: { text: prompt, delivery: 'submit' },
          target: { kind: 'existing', worktree: `id:${workspaceId}` },
          launchSource: 'usage_limit_hand_off'
        },
        { runtime: this.deps.runtime, caller: HAND_OFF_CALLER }
      )
    } catch (error) {
      // Nothing took the work on, so the chat still continues at the reset.
      await host.usageLimitContinue.resume(cut).catch(() => {})
      throw error
    }
    const { outcome } = launched
    const address =
      outcome.kind === 'structured'
        ? `${ORCA_SESSION_ADDRESS_PREFIX}${outcome.sessionId}`
        : outcome.handle
    const from = tuiAgentDisplayName(summary.agent) ?? summary.agent
    const to = tuiAgentDisplayName(target) ?? target
    card?.(() => ({
      kind: 'agent-handoff',
      launchId: operationId,
      agent: startedAgentSender(this.deps.runtime, address, target),
      task: `${from} hit its usage limit, so Orca handed this chat to ${to}.`
    }))
  }
}
