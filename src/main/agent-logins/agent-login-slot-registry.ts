// The process's login switching service, wired to Orca's accounts, usage readings and chats.
import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import type { Store } from '../persistence/loading-store/store'
import type { RateLimitService } from '../rate-limits/service/rate-limit-service'
import type { ClaudeRuntimeAuthService } from '../claude-accounts/runtime-auth-service'
import type { ClaudeAccountService } from '../claude-accounts/service'
import type { CodexAccountService } from '../codex-accounts/service'
import type { CodexRuntimeHomeService } from '../codex-accounts/runtime-home-service'
import { claudeStateFile } from '../claude-accounts/sign-in/claude-account-folder'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'
import { AgentLoginSlotService, type AgentLoginSlotDeps } from './agent-login-slot-service'
import { AgentLoginAutoSwitch, type AgentLoginNotice } from './agent-login-auto-switch'
import type { AgentLoginAccount } from './agent-login-catalog'
import { readClaudeIdentity, writeClaudeIdentity } from './agent-login-claude-identity'
import { installAgentLoginSelectionRoute } from './agent-login-selection-route'
import { normalizeClaudeRuntimeSelection } from '../claude-accounts/selection/runtime-selection'
import { normalizeCodexRuntimeSelection } from '../codex-accounts/account-management/runtime-selection'

let service: AgentLoginSlotService | null = null
let autoSwitch: AgentLoginAutoSwitch | null = null
let notify: ((notice: AgentLoginNotice) => void) | null = null
const switchListeners = new Set<() => void>()

export type AgentLoginSlotWiring = {
  store: Store
  rateLimits: RateLimitService
  claudeRuntimeAuth: ClaudeRuntimeAuthService
  claudeAccounts: ClaudeAccountService
  codexAccounts: CodexAccountService
  codexRuntimeHome: CodexRuntimeHomeService
}

function accountsFor(wiring: AgentLoginSlotWiring, agent: string): AgentLoginAccount[] {
  const settings = wiring.store.getSettings()
  const names = settings.managedAccountDisplayNames ?? {}
  if (agent === 'claude') {
    const router = wiring.claudeRuntimeAuth.router
    return settings.claudeManagedAccounts
      .filter((account) => (account.managedAuthRuntime ?? 'host') === 'host')
      .map((account) => {
        const home = router.accountHome(account.id)
        return {
          id: account.id,
          label: names.claude?.[account.id] || account.email,
          loginFile: join(home, '.credentials.json'),
          identityFile: claudeStateFile(home, router.userHome)
        }
      })
  }
  if (agent === 'codex') {
    return settings.codexManagedAccounts
      .filter((account) => (account.managedHomeRuntime ?? 'host') === 'host')
      .map((account) => ({
        id: account.id,
        label: names.codex?.[account.id] || account.email,
        loginFile: join(account.managedHomePath, 'auth.json')
      }))
  }
  return []
}

function afterSwitch(wiring: AgentLoginSlotWiring): AgentLoginSlotDeps['afterSwitch'] {
  return async ({ agent, from, to }) => {
    let fromIdentity: Record<string, unknown> | undefined
    if (agent === 'claude') {
      const stateFile = claudeStateFile(wiring.claudeRuntimeAuth.router.userConfigDir())
      fromIdentity = from?.source === 'account' ? undefined : readClaudeIdentity(stateFile)
      const identity =
        to.identity ?? (to.identityFile ? readClaudeIdentity(to.identityFile) : undefined)
      await writeClaudeIdentity(stateFile, identity)
      wiring.rateLimits.requestUsageReading('claude')
    }
    if (agent === 'codex') {
      // Codex keeps a launch copy of the default login; refresh it, then idle chats restart on it.
      wiring.codexRuntimeHome.syncForCurrentSelection()
      wiring.rateLimits.requestUsageReading('codex')
      const { releaseIdleChatsOnOtherAccount } =
        await import('../native-chat/agent-session-wire/host/structured-agent-session-account-switch')
      await releaseIdleChatsOnOtherAccount(getStructuredAgentSessionHost(), 'codex', () => true)
    }
    for (const listener of switchListeners) {
      listener()
    }
    return fromIdentity
  }
}

function isAutoSwitching(slots: AgentLoginSlotService): boolean {
  return Object.values(slots.read().agents).some((record) => record.adopted && record.autoSwitch)
}

export function installAgentLoginSlots(wiring: AgentLoginSlotWiring): AgentLoginSlotService {
  const userData = getAppEnvironment().getPath('userData')
  service = new AgentLoginSlotService({
    root: join(userData, 'agent-logins'),
    env: () => process.env,
    platform: process.platform,
    accounts: (agent) => accountsFor(wiring, agent),
    selectedAccountId: (agent) => {
      const settings = wiring.store.getSettings()
      if (agent === 'claude') {
        return normalizeClaudeRuntimeSelection(settings).host
      }
      return agent === 'codex' ? normalizeCodexRuntimeSelection(settings).host : null
    },
    selectSystemDefault: async (agent) => {
      if (agent === 'claude') {
        await wiring.claudeAccounts.selectAccountForTarget(null, { runtime: 'host' })
      } else if (agent === 'codex') {
        await wiring.codexAccounts.selectAccountForTarget(null, {
          runtime: 'host',
          wslDistro: null
        })
      }
    },
    rateLimits: () => wiring.rateLimits.getState(),
    afterSwitch: afterSwitch(wiring)
  })
  const created = service
  autoSwitch = new AgentLoginAutoSwitch(created, {
    notify: (notice) => notify?.(notice),
    translate: () =>
      getRuntimeDesktopSurface().translateNotification?.bind(getRuntimeDesktopSurface())
  })
  const check = autoSwitch
  let stopViewer: (() => void) | null = null
  const keepUsageFresh = (): void => {
    const watching = isAutoSwitching(created)
    if (watching && !stopViewer) {
      // Readings only flow while someone watches; automatic switching watches too.
      stopViewer = wiring.rateLimits.addUsageViewer()
    } else if (!watching && stopViewer) {
      stopViewer()
      stopViewer = null
    }
  }
  wiring.rateLimits.onStateChange(() => void check.check())
  let wasAutoSwitching = isAutoSwitching(created)
  created.onChange(() => {
    // Turning switching on also turns on auto-continue, which resumes the stopped work.
    const autoSwitching = isAutoSwitching(created)
    if (autoSwitching && !wasAutoSwitching) {
      wiring.store.updateSettings(
        { nativeChatAutoContinueAfterUsageLimit: true },
        { notifyListeners: true }
      )
    }
    wasAutoSwitching = autoSwitching
    keepUsageFresh()
    installAgentLoginSelectionRoute(async (agent, accountId) => {
      if (!created.isAdopted(agent)) {
        return false
      }
      if (accountId) {
        await created.switchTo(agent, accountId)
      }
      return true
    })
    void check.check()
  })
  keepUsageFresh()
  installAgentLoginSelectionRoute(async (agent, accountId) => {
    // System default saves normally: it is the link itself.
    if (!accountId || !created.isAdopted(agent)) {
      return false
    }
    await created.switchTo(agent, accountId)
    return true
  })
  // Agents save a refreshed login over the link; put it back where the selected login lives.
  const relink = setInterval(() => void created.reconcileAll(), 15_000)
  relink.unref?.()
  void created.reconcileAll()
  return created
}

export function getAgentLoginSlots(): AgentLoginSlotService | null {
  return service
}

/** Banner and phone push, set once the runtime that owns notifications exists. */
export function bindAgentLoginNotices(send: (notice: AgentLoginNotice) => void): void {
  notify = send
}

/** Moves whenever a converted agent's link moves, so usage-limit holds attribute again. */
export function agentLoginWitness(provider: string): string {
  const record = service?.read().agents[provider]
  return record?.adopted ? `:login:${record.activeLoginId ?? ''}:${record.switchedAt ?? 0}` : ''
}

export function subscribeAgentLoginSwitches(changed: () => void): () => void {
  switchListeners.add(changed)
  return () => switchListeners.delete(changed)
}
