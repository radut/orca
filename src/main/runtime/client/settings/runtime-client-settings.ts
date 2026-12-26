import { publishedLegacyChatPermissionMode } from '../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import * as managedAgents from '../../../orca-profiles/managed-policy/managed-runtime-policy'
import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../../../shared/orca-profiles/orca-cloud-team-policy'
import { SharingUnavailableOnHostError } from '../../../../shared/remote-runtime/host-status/sharing-unavailable-on-host'
import { isTeamFeatureBlocked } from '../../../orca-profiles/cloud-auth/active-team-capabilities'
import { applyPRBotAuthorOverride } from '../../../../shared/source-control/review-comments/pr-bot-author-overrides'
import { TASK_PROVIDERS } from '../../../../shared/work-items/task-providers'
import {
  applyTerminalQuickCommandMutation,
  type TerminalQuickCommandMutation
} from '../../../../shared/terminal/quick-commands/terminal-quick-commands'
import { haveSameDisabledTuiAgents } from '../../../../shared/agent-launch/catalog/tui-agent-selection'
import { normalizeSourceControlGroupOrder } from '../../../../shared/source-control/listing/source-control-group-order'
import { applyNativeChatSessionOptionSettingsMutation } from '../../../../shared/native-chat/input/session-options/native-chat-session-option-defaults'
import type { NativeChatSessionOptionSettingsMutation } from '../../../../shared/native-chat/input/native-chat-session-options'
import { getHostDisplayLabelOverrides } from '../../../../shared/execution-host/host-setting-overrides'
import { getSettingsFocusedExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { normalizeDefaultWorktreeHostId } from '../../../../shared/execution-host/default-worktree-host'
import { getDefaultWorkspaceCleanupRules } from '../../../../shared/workspace-cleanup/workspace-cleanup-policy'
import { HistoryCleanupSave } from './runtime-client-history-cleanup-save'
import { projectChatPreferences } from '../../agent-session/launch/runtime-native-chat-preference-events'
import { nativeChatLinksBareGitHubReferences } from '../../../../shared/native-chat/settings/native-chat-appearance-settings'
import type { TerminalQuickCommand } from '../../../../shared/terminal/quick-commands/terminal-quick-command-types'
import { hermesLaunchNeedsPlugin } from '../../../hermes/hermes-arguments-profile'
import { normalizePRAutoRefreshCadence } from '../../../../shared/source-control/hosted-review/review-refresh-policy'
import {
  agentLaunchSettingsMutationUpdates,
  projectAgentLaunchSettings,
  type AgentLaunchSettings,
  type AgentLaunchSettingsMutation
} from '../../../../shared/agent-launch/choices/agent-launch-settings'
import { composeAgentLaunchProfile } from '../../../../shared/agent-launch/choices/tui-agent-launch-defaults'
import { agentLaunchSettingsRollbackUpdates } from '../../terminal/launch/agent-launch-settings-rollback'
import {
  buildRuntimeClientSettingsPatch,
  projectHostNotificationSettings,
  projectRuntimeClientSettingsDefaults,
  runtimeClientSettingsUpdateMovesWorktreeRoots,
  type RuntimeClientSettings,
  type RuntimeClientSettingsUpdate,
  type RuntimeHostDisplayLabelOverrides
} from './runtime-client-settings-shape'
import { projectRuntimeClientSettingsUpdateReply } from './runtime-client-settings-update-reply'
import { normalizeNewTabMenuLayout } from '../../../../shared/new-tab-menu/new-tab-menu-layout'
import { projectSourceControlLaunchRecipes } from './runtime-client-source-control-ai-projection'
import * as hookReconcile from './runtime-client-settings-hook-reconcile'
import { projectHostOwnedSettings } from '../../../../shared/settings/host-owned-settings'
import { projectTerminalClientSettings } from './runtime-client-terminal-settings'
import { trackAutomaticAccountSwitchingSettingUpdate } from '../../../telemetry/automatic-account-switch-limit-telemetry'
import { projectHostChatPreferences } from '../../../../shared/settings/host-chat-preferences'
import {
  withheldSharingSettings,
  type RuntimeSharingServicePresence
} from './runtime-sharing-withheld-settings'
import { assertWindowMaterial, projectPhonePreferences } from './client-terminal-preferences'

export class RuntimeClientSettingsController {
  private reconciliationGeneration = 0
  private reconciliationTail: Promise<void> = Promise.resolve()
  private readonly historyCleanup = new HistoryCleanupSave()

  constructor(
    private readonly store: hookReconcile.SettingsStore | null,
    private readonly notifyReposChanged: (() => void) | undefined = undefined,
    private readonly sharingServices: RuntimeSharingServicePresence | undefined = undefined,
    private readonly isHeadless: () => boolean = () => false
  ) {}

  private readSettings() {
    if (!this.store?.getSettings) {
      throw new Error('runtime_unavailable')
    }
    return this.store.getSettings()
  }

  get(): RuntimeClientSettings {
    const settings = this.readSettings()
    const voice = settings.voice
    // Older clients read permission from composed argument text, before a stored choice existed.
    const launchProfile = composeAgentLaunchProfile(settings, process.platform)
    return {
      ...projectHostOwnedSettings(settings, withheldSharingSettings(this.sharingServices)),
      ...projectHostChatPreferences(settings),
      ...projectPhonePreferences(settings),
      defaultTuiAgent: settings.defaultTuiAgent ?? null,
      defaultWorktreeHostId: normalizeDefaultWorktreeHostId(settings.defaultWorktreeHostId),
      newWorkspaceSetupOnly: false,
      disabledTuiAgents: managedAgents.withManagedDisabledAgents(settings.disabledTuiAgents ?? []),
      agentCmdOverrides: settings.agentCmdOverrides ?? {},
      agentDefaultArgs: launchProfile.agentDefaultArgs,
      agentDefaultEnv: launchProfile.agentDefaultEnv,
      agentStatusHooksEnabled: settings.agentStatusHooksEnabled !== false,
      claudeSubagentNavigationEnabled: settings.claudeSubagentNavigationEnabled !== false,
      ...projectTerminalClientSettings(settings),
      defaultTaskSource: settings.defaultTaskSource ?? 'github',
      defaultTaskViewPreset: settings.defaultTaskViewPreset ?? 'issues',
      visibleTaskProviders: settings.visibleTaskProviders ?? [...TASK_PROVIDERS],
      defaultRepoSelection: settings.defaultRepoSelection ?? null,
      // Persisted settings can violate the paired client's string-array contract.
      defaultLinearTeamSelection: Array.isArray(settings.defaultLinearTeamSelection)
        ? settings.defaultLinearTeamSelection.filter((id): id is string => typeof id === 'string')
        : null,
      githubProjects: settings.githubProjects,
      experimentalNewWorktreeCardStyle: settings.experimentalNewWorktreeCardStyle === true,
      experimentalWorktreeCardV2: settings.experimentalWorktreeCardV2 === true,
      skillsPageAvailable: settings.skillsPageAvailable === true,
      worktreeCardStyleInSettings: settings.worktreeCardStyleInSettings === true,
      worktreeCardDetailsRow: settings.worktreeCardDetailsRow !== false,
      compactWorktreeCards: settings.compactWorktreeCards === true,
      showPinnedWorktreesInGroups: settings.showPinnedWorktreesInGroups === true,
      minimaxGroupId: settings.minimaxGroupId ?? '',
      minimaxUsageModels: settings.minimaxUsageModels ?? 'general',
      minimaxEndpoint: settings.minimaxEndpoint ?? 'overseas',
      zcodePlanSite: settings.zcodePlanSite ?? 'zai',
      prBotAuthorOverrides: settings.prBotAuthorOverrides ?? [],
      // Paired clients order their Source Control lists the way this desktop does.
      sourceControlGroupOrder: normalizeSourceControlGroupOrder(settings.sourceControlGroupOrder),
      sourceControlCompareAgainstUpstream: settings.sourceControlCompareAgainstUpstream === true,
      prAutoRefresh: normalizePRAutoRefreshCadence(settings.prAutoRefresh),
      diffShowWhitespace: settings.diffShowWhitespace === true,
      // Paired clients render the same + menu customization they can edit.
      newTabMenuLayout: normalizeNewTabMenuLayout(settings.newTabMenuLayout),
      floatingTerminalNewTabMenuLayout: normalizeNewTabMenuLayout(
        settings.floatingTerminalNewTabMenuLayout
      ),
      ...(this.sharingServices?.artifacts() === false
        ? {}
        : {
            artifactSharingBlockedByTeam: isTeamFeatureBlocked(
              ORCA_CLOUD_TEAM_POLICY_FLAGS.artifactSharing
            )
          }),
      worktreeVisibilityDefaults: settings.worktreeVisibilityDefaults ?? { external: 'hide' },
      workspaceCleanupPolicy: settings.workspaceCleanupPolicy ?? getDefaultWorkspaceCleanupRules(),
      machineName: settings.machineName ?? '',
      // A paired browser dictates through this host, which refuses unless these allow it.
      voice: { enabled: voice?.enabled === true, sttModel: voice?.sttModel ?? '' },
      nativeChatPermissionMode: publishedLegacyChatPermissionMode(settings),
      ...projectChatPreferences(settings),
      // Phones follow this desktop's choice; absence from older hosts means on.
      nativeChatLinkBareGitHubReferences: nativeChatLinksBareGitHubReferences(settings),
      hostNotifications: projectHostNotificationSettings(settings.notifications),
      trackerAccountHost: getSettingsFocusedExecutionHostId(settings),
      // Why projected: a paired client's AI buttons start these actions' agents, and must honour
      // the agent saved for each one as the desktop does. Absent on older hosts.
      sourceControlAi: projectSourceControlLaunchRecipes(settings),
      ...projectRuntimeClientSettingsDefaults(settings, this.isHeadless()),
      hostSettingOverrides: Object.fromEntries(
        [
          ...getHostDisplayLabelOverrides({ hostSettingOverrides: settings.hostSettingOverrides })
        ].map(([hostId, displayLabel]) => [hostId, { displayLabel }])
      ) as RuntimeHostDisplayLabelOverrides,
      ...(this.historyCleanup.unsaved ? { historyCleanupUnsaved: true } : {})
    }
  }

  async update(updates: RuntimeClientSettingsUpdate) {
    if (!this.store?.getSettings || !this.store.updateSettings) {
      throw new Error('runtime_unavailable')
    }
    if (
      updates.agentSkillSharingEnabled !== undefined &&
      this.sharingServices?.skills() === false
    ) {
      throw new SharingUnavailableOnHostError('skills')
    }
    if (updates.artifactSharingEnabled !== undefined) {
      if (this.sharingServices?.artifacts() === false) {
        throw new SharingUnavailableOnHostError('artifacts')
      }
      if (isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.artifactSharing)) {
        throw new Error('Artifact sharing is turned off by your team.')
      }
    }
    assertWindowMaterial(updates.windowMaterial)
    const heldProof = hookReconcile.pendingBirthProof()
    const pending = hookReconcile.loadAgentHookEdit(this.store, updates, heldProof)
    const hooks = pending ? await pending : null
    let beforeSettings = this.store.getSettings()
    // Legacy clients can select an agent or a shell, but cannot select None.
    const patch = managedAgents.keepOwnDisabledAgents(
      buildRuntimeClientSettingsPatch(beforeSettings, updates, process.platform),
      beforeSettings.disabledTuiAgents
    )
    if (hooks) {
      const saved = await hooks.saveAgentHookEdit(this.store, patch)
      hookReconcile.trackHookSetting(saved.before, saved.result, updates)
      beforeSettings = saved.before
      if (!hookReconcile.isModeOnlyHookEdit(updates)) {
        await saved.hookResult
      }
    } else {
      this.historyCleanup.apply(this.store, updates, patch)
    }
    const settings = this.store.getSettings()
    hookReconcile.trackHookSetting(beforeSettings, settings, updates, hooks ? null : undefined)
    trackAutomaticAccountSwitchingSettingUpdate(beforeSettings, settings, updates)
    await hookReconcile.reconcileAgentView(beforeSettings, settings, updates, this.store, heldProof)
    // Nesting or workspaceDir changes move the worktree roots the base-directory watcher follows.
    if (runtimeClientSettingsUpdateMovesWorktreeRoots(updates)) {
      this.notifyReposChanged?.()
    }
    const reconcile = hookReconcile.settingsUpdateHookReconcile(beforeSettings, settings, updates)
    if (reconcile) {
      await this.reconcileManagedAgentHooks({ hermesOnly: reconcile === 'hermes', heldProof })
    }
    await this.historyCleanup.save(this.store, updates)
    return projectRuntimeClientSettingsUpdateReply(this.get(), updates)
  }

  getTerminalQuickCommands(): TerminalQuickCommand[] {
    return this.readSettings().terminalQuickCommands ?? []
  }

  getAgentLaunch(): AgentLaunchSettings {
    return projectAgentLaunchSettings(this.readSettings(), process.platform)
  }

  async mutateAgentLaunch(mutation: AgentLaunchSettingsMutation): Promise<AgentLaunchSettings> {
    const store = this.store
    if (!store?.getSettings || !store.updateSettings || !store.runDurableMutation) {
      throw new Error('runtime_unavailable')
    }
    const applySettings = store.updateSettings.bind(store)
    const heldProof = hookReconcile.pendingBirthProof()
    const committed = await store.runDurableMutation(() => {
      const before = store.getSettings()
      const updates = agentLaunchSettingsMutationUpdates(before, mutation, process.platform)
      applySettings(updates, { notifyListeners: true })
      const applied = store.getSettings()
      return {
        value: {
          settings: projectAgentLaunchSettings(applied, process.platform),
          reconcileHooks:
            updates.disabledTuiAgents !== undefined &&
            !haveSameDisabledTuiAgents(before.disabledTuiAgents, applied.disabledTuiAgents),
          reconcileHermesHooks: hermesLaunchNeedsPlugin(before, applied)
        },
        writtenHostIds: [],
        rollback: () => {
          const rollback = agentLaunchSettingsRollbackUpdates(
            before,
            applied,
            store.getSettings(),
            updates
          )
          if (Object.keys(rollback).length > 0) {
            applySettings(rollback, { notifyListeners: true })
          }
        }
      }
    })
    if (committed.reconcileHooks || committed.reconcileHermesHooks) {
      void this.reconcileManagedAgentHooks({
        hermesOnly: !committed.reconcileHooks,
        heldProof: heldProof ?? hookReconcile.pendingBirthProof()
      }).catch((error) => {
        console.error(
          '[agent-hooks] Failed to reconcile managed hooks after saving launch settings:',
          error
        )
      })
    }
    return committed.settings
  }

  updateTerminalQuickCommands(mutation: TerminalQuickCommandMutation): TerminalQuickCommand[] {
    if (!this.store?.getSettings || !this.store.updateSettings) {
      throw new Error('runtime_unavailable')
    }
    const current = this.getTerminalQuickCommands()
    const next = applyTerminalQuickCommandMutation(current, mutation)
    this.store.updateSettings({ terminalQuickCommands: next }, { notifyListeners: true })
    return this.getTerminalQuickCommands()
  }

  updatePRBotAuthorOverride(args: { author: string; isBot: boolean }): RuntimeClientSettings {
    if (!this.store?.getSettings || !this.store.updateSettings) {
      throw new Error('runtime_unavailable')
    }
    const current = this.store.getSettings().prBotAuthorOverrides
    this.store.updateSettings(
      { prBotAuthorOverrides: applyPRBotAuthorOverride(current, args.author, args.isBot) },
      { notifyListeners: true }
    )
    return this.get()
  }

  updateNativeChatSessionOptions(mutation: NativeChatSessionOptionSettingsMutation): void {
    if (!this.store?.getSettings || !this.store.updateSettings) {
      throw new Error('runtime_unavailable')
    }
    const next = applyNativeChatSessionOptionSettingsMutation(
      this.store.getSettings().nativeChatSessionOptions,
      mutation
    )
    if (next) {
      this.store.updateSettings({ nativeChatSessionOptions: next }, { notifyListeners: true })
    }
  }

  /** `hermesOnly` leaves other agents alone; a full reconcile queued after it covers Hermes too. */
  private reconcileManagedAgentHooks({
    hermesOnly = false,
    heldProof = hookReconcile.pendingBirthProof()
  }: { hermesOnly?: boolean; heldProof?: Promise<void> | null } = {}): Promise<void> {
    const generation = hermesOnly ? this.reconciliationGeneration : ++this.reconciliationGeneration
    const run = () =>
      hookReconcile.runManagedHookReconcile({
        owner: this,
        store: this.store,
        hermesOnly,
        heldProof,
        isCurrent: () => generation === this.reconciliationGeneration
      })
    const reconciliation = this.reconciliationTail.then(() =>
      heldProof ? heldProof.then(run) : run()
    )
    this.reconciliationTail = reconciliation.catch(() => {})
    return reconciliation
  }
}
