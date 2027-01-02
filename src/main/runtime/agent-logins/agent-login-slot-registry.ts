// The process's login switching service, wired to Orca's accounts, usage readings and chats.
import { basename, dirname, join } from 'node:path'
import {
  watchDirectoryEntries,
  type DirectoryEntryWatch
} from '../../filesystem/directory-entry-watch'
import { getAppEnvironment } from '#shared/app-lifecycle/app-environment'
import { CLAUDE_INJECTED_CONFIG_DIR_ENV } from '#shared/agent-accounts/claude/claude-profile-routing'
import type { Store } from '../../persistence/loading-store/store'
import type { RateLimitService } from '../../rate-limits/service/rate-limit-service'
import type { ClaudeRuntimeAuthService } from '../../claude-accounts/runtime-auth-service'
import type { ClaudeAccountService } from '../../claude-accounts/service'
import type { CodexAccountService } from '../../codex-accounts/service'
import type { CodexRuntimeHomeService } from '../../codex-accounts/runtime-home-service'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { agentLoginNotice, notifyLinkedTerminalRestart } from './agent-login-notices'
import { getRuntimeDesktopSurface } from '../construction/runtime-desktop-surface'
import type { AutomaticSwitchAdapter } from '../../providers/accounts/automatic-switch-adapter'
import { linkedLoginSwitchAdapter } from './agent-login-switch-adapter'
export { bindAgentLoginNotices } from './agent-login-notices'
import { AgentLoginSlotService, type AgentLoginSlotDeps } from './agent-login-slot-service'
import type { AgentLoginAccount } from './agent-login-catalog'
import {
  installAgentLoginSelectionRoute,
  linkedLoginSelection
} from '../../agent-login-route/agent-login-selection-route'
import { claudeGlobalConfigPath } from './agent-login-identity'
import { claimDefaultSignIns, placeOlderOriginals } from './agent-login-placement'
import { syncLiveLogin } from './agent-login-live-sync'
import { reconcileAndNoticeReselects } from './agent-login-live-reselect'
import { normalizeClaudeRuntimeSelection } from '../../claude-accounts/selection/runtime-selection'
import { normalizeCodexRuntimeSelection } from '../../codex-accounts/account-management/runtime-selection'

let service: AgentLoginSlotService | null = null
const switchListeners = new Set<() => void>()
const changeListeners = new Set<() => void>()
const linkedUsageAgents: readonly ('claude' | 'codex')[] = ['claude', 'codex']
let slotRevision = 0

export function getAgentLoginSlotRevision(): number {
  return slotRevision
}

export type AgentLoginSlotWiring = {
  store: Store
  rateLimits: RateLimitService
  claudeRuntimeAuth: ClaudeRuntimeAuthService
  claudeAccounts: ClaudeAccountService
  codexAccounts: CodexAccountService
  codexRuntimeHome: CodexRuntimeHomeService
}

async function accountsFor(
  wiring: AgentLoginSlotWiring,
  agent: string
): Promise<AgentLoginAccount[]> {
  const settings = wiring.store.getSettings()
  const names = settings.managedAccountDisplayNames ?? {}
  if (agent === 'claude') {
    const router = wiring.claudeRuntimeAuth.router
    return Promise.all(
      settings.claudeManagedAccounts
        .filter((account) => (account.managedAuthRuntime ?? 'host') === 'host')
        .map(async (account) => {
          const home = router.accountHome(account.id)
          return {
            id: account.id,
            label: names.claude?.[account.id] || account.email,
            loginFile: join(home, '.credentials.json'),
            claudeConfigFile: await claudeGlobalConfigPath(home, router.userHome)
          }
        })
    )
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
  return async ({ agent, adapter, from, to }) => {
    if (agent === 'codex') {
      wiring.codexRuntimeHome.syncForCurrentSelection()
    }
    for (const listener of switchListeners) {
      listener()
    }
    if ((agent !== 'claude' && agent !== 'codex') || from?.id === to.id) {
      return
    }
    const selection = linkedLoginSelection(agent)
    if (!selection || selection.accountId !== to.id) {
      return
    }
    notifyLinkedTerminalRestart(agent, adapter.name, selection.switchedAt)
    const committed = (): boolean => {
      const current = linkedLoginSelection(agent)
      return (
        current?.accountId === selection.accountId && current.switchedAt === selection.switchedAt
      )
    }
    const { releaseIdleChatsOnOtherAccount } =
      await import('../../native-chat/agent-session-wire/host/structured-agent-session-account-switch')
    await releaseIdleChatsOnOtherAccount(getStructuredAgentSessionHost(), agent, committed)
  }
}

function isAutoSwitching(slots: AgentLoginSlotService): boolean {
  return Object.values(slots.current().agents).some((record) => record.adopted && record.autoSwitch)
}

/** Agents save a refreshed login over their own file: watch each converted agent's login folder
 *  and save the change into its account, instead of polling. */
function watchLoginFiles(slots: AgentLoginSlotService): () => void {
  const watchers = new Map<string, DirectoryEntryWatch>()
  let pending: ReturnType<typeof setTimeout> | undefined
  const saveChanged = (): void => {
    clearTimeout(pending)
    pending = setTimeout(
      () => void reconcileAndNoticeReselects(slots).then(() => claimDefaultSignIns(slots)),
      250
    )
  }
  const sync = (): void => {
    const wanted = new Map<string, string>()
    for (const [agent, record] of Object.entries(slots.current().agents)) {
      if (record.adopted) {
        const path = slots.loginPath(agent)
        wanted.set(dirname(path), basename(path))
      }
    }
    for (const [dir, watcher] of watchers) {
      if (!wanted.has(dir)) {
        watcher.close()
        watchers.delete(dir)
      }
    }
    for (const [dir, name] of wanted) {
      if (watchers.has(dir)) {
        continue
      }
      // A missed event (null) may have been the login file, so it counts as a change.
      const watcher = watchDirectoryEntries(
        dir,
        [name],
        (file) => {
          if (file === null || file === name) {
            saveChanged()
          }
        },
        () => {
          console.warn('[agent-logins] Could not watch a login folder:', dir)
          watchers.delete(dir)
        }
      )
      watchers.set(dir, watcher)
    }
  }
  sync()
  return sync
}

export async function installAgentLoginSlots(
  wiring: AgentLoginSlotWiring
): Promise<AgentLoginSlotService> {
  const userData = getAppEnvironment().getPath('userData')
  service = new AgentLoginSlotService({
    root: join(userData, 'agent-logins'),
    env: () => ({
      ...process.env,
      CLAUDE_CONFIG_DIR: wiring.claudeRuntimeAuth.router.userConfigDir(),
      [CLAUDE_INJECTED_CONFIG_DIR_ENV]: undefined
    }),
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
    syncLiveLogin,
    afterSwitch: afterSwitch(wiring)
  })
  const created = service
  const initial = await created.read()
  const syncWatchers = watchLoginFiles(created)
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
  let wasAutoSwitching = isAutoSwitching(created)
  const usageSelection = new Map<string, string | null>()
  created.onChange(() => {
    slotRevision++
    for (const agent of linkedUsageAgents) {
      const record = created.current().agents[agent]
      const next = record?.adopted ? (record.activeLoginId ?? '') : null
      if (next !== (usageSelection.get(agent) ?? null)) {
        usageSelection.set(agent, next)
        wiring.rateLimits.refreshAfterLinkedAccountChange(agent)
      }
    }
    for (const listener of changeListeners) {
      listener()
    }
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
    syncWatchers()
  })
  keepUsageFresh()
  installAgentLoginSelectionRoute(
    async (agent, accountId) => {
      if (!accountId || !(await created.isAdopted(agent))) {
        return false
      }
      const settings = wiring.store.getSettings()
      const wsl =
        agent === 'claude'
          ? settings.claudeManagedAccounts.find((account) => account.id === accountId)
              ?.managedAuthRuntime === 'wsl'
          : settings.codexManagedAccounts.find((account) => account.id === accountId)
              ?.managedHomeRuntime === 'wsl'
      if (wsl) {
        return false
      }
      await created.switchTo(agent, accountId)
      return true
    },
    (agent) => created.current().agents[agent]?.adopted === true,
    (agent) => {
      const record = created.current().agents[agent]
      return record?.adopted && record.activeLoginId
        ? { accountId: record.activeLoginId, switchedAt: record.switchedAt }
        : null
    }
  )
  if (initial.agents.claude?.adopted) {
    await wiring.claudeRuntimeAuth
      .syncForCurrentSelection({ runtime: 'host' })
      .catch((error: unknown) =>
        console.warn('[agent-logins] Could not initialize the Claude route:', error)
      )
  }
  // Read the record once, then save what agents wrote and watch what it converted.
  // Older converts kept the default login as an unnamed row: place it among the accounts first.
  void placeOlderOriginals(created)
    .catch((error: unknown) => console.warn('[agent-logins] Could not place older rows:', error))
    .then(() => created.reconcileAll())
    .then(() => claimDefaultSignIns(created))
    .then(() => {
      wasAutoSwitching = isAutoSwitching(created)
      keepUsageFresh()
      syncWatchers()
    })
  return created
}

export function getAgentLoginSlots(): AgentLoginSlotService | null {
  return service
}

/** Moves whenever a converted agent's account switches, so usage-limit holds attribute again. */
export function agentLoginWitness(provider: string): string {
  const record = service?.current().agents[provider]
  return record?.adopted ? `:login:${record.activeLoginId ?? ''}:${record.switchedAt ?? 0}` : ''
}

/** Any change of the switching record (a switch, Convert, a new account), even before the service
 *  exists; account lists that show the linked selection republish on it. */
export function subscribeAgentLoginChanges(changed: () => void): () => void {
  changeListeners.add(changed)
  return () => changeListeners.delete(changed)
}

export function subscribeAgentLoginSwitches(changed: () => void): () => void {
  switchListeners.add(changed)
  return () => switchListeners.delete(changed)
}

/** The automatic switch for an agent: its login file once converted, else the saved accounts. */
export function withLinkedLoginSwitching(managed: AutomaticSwitchAdapter): AutomaticSwitchAdapter {
  return linkedLoginSwitchAdapter(managed, {
    slots: () => service,
    revision: getAgentLoginSlotRevision,
    notify: agentLoginNotice,
    translate: () => {
      const surface = getRuntimeDesktopSurface()
      return surface.translateNotification?.bind(surface)
    }
  })
}
