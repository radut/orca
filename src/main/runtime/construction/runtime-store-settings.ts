import type { ClientReadableSettings } from '#shared/rpc-contract/client-ui/client-readable-setting-declarations'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { HostOwnedSettings } from '../../../shared/settings/host-owned-settings'

/** The settings the runtime reads through RuntimeStore.getSettings(). */
export type RuntimeStoreSettings = Partial<Pick<GlobalSettings, 'uiLanguage'>> & {
  terminalEqualizeSplits?: boolean
  terminalEqualizeSplitsNoticePending?: boolean
  agentCliUpdateMode?: GlobalSettings['agentCliUpdateMode']
  checkAgentCliUpdates?: boolean
  agentCliAutoUpdateDefault?: GlobalSettings['agentCliAutoUpdateDefault']
  telemetry?: GlobalSettings['telemetry']
  browserClientHostedRemoteEnabled?: GlobalSettings['browserClientHostedRemoteEnabled']
  autoRenameBranchFromWork?: GlobalSettings['autoRenameBranchFromWork']
  nativeChatAgentAutoRestart?: GlobalSettings['nativeChatAgentAutoRestart']
  notifications?: GlobalSettings['notifications']
  claudeManagedAccounts?: GlobalSettings['claudeManagedAccounts']
  claudeOAuthUsageEnabled?: GlobalSettings['claudeOAuthUsageEnabled']
  httpProxyUrl?: GlobalSettings['httpProxyUrl']
  httpProxyBypassRules?: GlobalSettings['httpProxyBypassRules']
  activeClaudeManagedAccountId?: GlobalSettings['activeClaudeManagedAccountId']
  activeClaudeManagedAccountIdsByRuntime?: GlobalSettings['activeClaudeManagedAccountIdsByRuntime']
  activeCodexManagedAccountId?: GlobalSettings['activeCodexManagedAccountId']
  activeCodexManagedAccountIdsByRuntime?: GlobalSettings['activeCodexManagedAccountIdsByRuntime']
  agentWorkspaceTrustEnabled?: GlobalSettings['agentWorkspaceTrustEnabled']
  codexManagedAccounts?: GlobalSettings['codexManagedAccounts']
  automaticAccountSwitchHistory?: GlobalSettings['automaticAccountSwitchHistory']
  automaticAccountSwitchFloors?: GlobalSettings['automaticAccountSwitchFloors']
  managedAccountDisplayNames?: GlobalSettings['managedAccountDisplayNames']
  codexSessionSourceHome?: GlobalSettings['codexSessionSourceHome']
  workspaceDir: string
  nestWorkspaces: boolean
  workspaceDirHistory?: GlobalSettings['workspaceDirHistory']
  // Read by worktree placement: decides whether this project's worktrees
  // mirror into a WSL distro instead of the Windows drive.
  localWindowsRuntimeDefault?: GlobalSettings['localWindowsRuntimeDefault']
  // WSL-host-only explanations and routing need the setting on (the default).
  experimentalWslHosts?: GlobalSettings['experimentalWslHosts']
  // The Fleet page's switch: fleet RPCs, the fleet log and drains act only while it is on.
  experimentalFleetDashboard?: GlobalSettings['experimentalFleetDashboard']
  // The worker fleet's switch: leases, wake holds, moves, placement and logins act only while it is on.
  experimentalWorkerFleet?: GlobalSettings['experimentalWorkerFleet']
  refreshLocalBaseRefOnWorktreeCreate: boolean
  branchPrefix: GlobalSettings['branchPrefix']
  branchPrefixCustom: string
  defaultTuiAgent?: GlobalSettings['defaultTuiAgent']
  defaultWorktreeHostId?: GlobalSettings['defaultWorktreeHostId']
  experimentalUnifiedSidebar?: GlobalSettings['experimentalUnifiedSidebar']
  unifiedSidebarView?: GlobalSettings['unifiedSidebarView']
  newWorkspaceSetupOnly?: GlobalSettings['newWorkspaceSetupOnly']
  disabledTuiAgents?: GlobalSettings['disabledTuiAgents']
  agentCmdOverrides?: GlobalSettings['agentCmdOverrides']
  aiReview?: GlobalSettings['aiReview']
  agentLaunchChoices?: GlobalSettings['agentLaunchChoices']
  agentDefaultArgs?: GlobalSettings['agentDefaultArgs']
  agentDefaultEnv?: GlobalSettings['agentDefaultEnv']
  customAcpAgents?: GlobalSettings['customAcpAgents']
  customCliAgents?: GlobalSettings['customCliAgents']
  agentPermissionDefault?: GlobalSettings['agentPermissionDefault']
  agentPermissionOverrides?: GlobalSettings['agentPermissionOverrides']
  terminalWindowsShell?: GlobalSettings['terminalWindowsShell']
  // Read by the launch-line carry rule to name the shell a local line is typed into.
  terminalDefaultShell?: GlobalSettings['terminalDefaultShell']
  floatingTerminalEnabled?: GlobalSettings['floatingTerminalEnabled']
  floatingTerminalCwd?: GlobalSettings['floatingTerminalCwd']
  floatingTerminalTrustedCwds?: GlobalSettings['floatingTerminalTrustedCwds']
  agentHookAdmission?: GlobalSettings['agentHookAdmission']
  followSymlinkedDirectories?: GlobalSettings['followSymlinkedDirectories']
  tabAutoGenerateTitle?: GlobalSettings['tabAutoGenerateTitle']
  theme?: GlobalSettings['theme']
  agentDefaultSurface?: GlobalSettings['agentDefaultSurface']
  agentDefaultSurfaceChosen?: GlobalSettings['agentDefaultSurfaceChosen']
  nativeChatProviders?: GlobalSettings['nativeChatProviders']
  antigravityChatAuth?: GlobalSettings['antigravityChatAuth']
  botsEnabled?: GlobalSettings['botsEnabled']
  terminalQuickCommands?: GlobalSettings['terminalQuickCommands']
  gitlabProjects?: GlobalSettings['gitlabProjects']
  mobileAutoRestoreFitMs?: number | null
  mobileEmulatorEnabled?: boolean
  mobileEmulatorDefaultDeviceUdid?: string | null
  machineName?: GlobalSettings['machineName']
  voice?: GlobalSettings['voice']
  claudeAgentTeamsMode?: GlobalSettings['claudeAgentTeamsMode']
  claudeAccountSwitchRunningSessions?: GlobalSettings['claudeAccountSwitchRunningSessions']
  antigravityAccountSwitchRunningSessions?: GlobalSettings['antigravityAccountSwitchRunningSessions']
  // Read query-responder kill switches per ingested chunk to capture reply ownership.
  terminalMainSideEffectAuthority?: GlobalSettings['terminalMainSideEffectAuthority']
  terminalHiddenDeliveryGate?: GlobalSettings['terminalHiddenDeliveryGate']
  terminalModelQueryAuthority?: GlobalSettings['terminalModelQueryAuthority']
  terminalInlineImages?: GlobalSettings['terminalInlineImages']
  worktreeVisibilityDefaults?: GlobalSettings['worktreeVisibilityDefaults']
  allowedUncHosts?: GlobalSettings['allowedUncHosts']
  workspaceCleanupPolicy?: GlobalSettings['workspaceCleanupPolicy']
  hostSettingOverrides?: GlobalSettings['hostSettingOverrides']
  activeRuntimeEnvironmentId?: GlobalSettings['activeRuntimeEnvironmentId']
  nativeChatSessionOptions?: GlobalSettings['nativeChatSessionOptions']
  nativeChatPermissionMode?: GlobalSettings['nativeChatPermissionMode']
  nativeChatQueueFollowUps?: GlobalSettings['nativeChatQueueFollowUps']
  botFollowUps?: GlobalSettings['botFollowUps']
  botCodeWork?: GlobalSettings['botCodeWork']
  botQuestions?: GlobalSettings['botQuestions']
  botWorkIntro?: GlobalSettings['botWorkIntro']
  nativeChatInlineVisuals?: GlobalSettings['nativeChatInlineVisuals']
  experimentalSharedCodexServers?: GlobalSettings['experimentalSharedCodexServers']
  experimentalSharedCodexServersUserSet?: GlobalSettings['experimentalSharedCodexServersUserSet']
  aiVaultSearch?: GlobalSettings['aiVaultSearch']
  sourceControlAi?: GlobalSettings['sourceControlAi']
  commitMessageAi?: GlobalSettings['commitMessageAi']
} & Partial<HostOwnedSettings> &
  Partial<ClientReadableSettings> &
  Pick<GlobalSettings, 'nativeChatCiResultLines' | 'nativeChatPromptSuggestions'>
