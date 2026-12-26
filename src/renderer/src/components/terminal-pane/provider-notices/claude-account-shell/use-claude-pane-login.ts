import { useMemo } from 'react'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { useRuntimeHostStatusViewSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { emptyClaudeAccountsState } from '@/runtime/provider-accounts/observations/runtime-provider-accounts-client'
import { useHostAccountsSnapshot } from '@/runtime/provider-accounts/observations/use-host-accounts-snapshot'
import { getClaudeAccountLabel } from '@/lib/provider-accounts/claude-account-label'
import { useProviderAccountList } from '@/components/status-bar/accounts/use-provider-account-list'
import { paneClaudeAccountOwner } from '../../host-state/terminal-pane-claude-target'
import { makePaneKey } from '../../../../../../shared/workspace-layout/stable-pane-id'
import { normalizeAgentProviderSession } from '../../../../../../shared/agent-session/lifecycle/agent-session-resume'
import {
  claudePaneLogin,
  resolveClaudePaneFolder,
  type ClaudePaneLogin
} from '../../../../../../shared/agent-accounts/claude/claude-pane-account-folder'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

const LOCAL: RuntimeClientTarget = { kind: 'local' }
const EMPTY = emptyClaudeAccountsState()

export type ClaudePaneLoginView = {
  login: ClaudePaneLogin
  owner: RuntimeClientTarget
  /** The account the pane runs on. */
  accountLabel: string
  /** The host's selected account, which new Claude sessions start on. */
  selectedLabel: string
}

/** A Claude pane's login from the config folder its hooks reported and its host's account list. */
export function useClaudePaneLogin(tabId: string, leafId: string): ClaudePaneLoginView | null {
  const paneKey = makePaneKey(tabId, leafId)
  const transcriptPath = useAppStoreFields(['agentStatusByPaneKey'], (state) => {
    const entry = state.agentStatusByPaneKey.get(paneKey)
    return entry?.agentType === 'claude' && !entry.structuredHostOwned
      ? normalizeAgentProviderSession(entry.providerSession)?.transcriptPath
      : undefined
  })
  // Why read once per transcript: a pane's host doesn't change while its Claude runs.
  const owner = useMemo(
    () => (transcriptPath ? paneClaudeAccountOwner(tabId) : null),
    [transcriptPath, tabId]
  )
  const environmentId = owner?.kind === 'environment' ? owner.environmentId : null
  const remotePlatform = useRuntimeHostStatusViewSelector(
    environmentId,
    (entry) => entry?.status?.hostPlatform ?? null
  )
  const platform = environmentId ? remotePlatform : getRendererAppPlatform()
  const saved = useAppStoreKey('settings', (settings) => settings?.claudeManagedAccounts)
  // Why this device's own rows and selection: a pane here runs on this device's accounts, not the focused host's.
  const syncKey = useAppStoreKey('settings', (settings) =>
    JSON.stringify([
      settings?.claudeManagedAccounts.map((a) => [a.id, a.updatedAt]),
      settings?.activeClaudeManagedAccountId,
      settings?.activeClaudeManagedAccountIdsByRuntime?.host
    ])
  )
  const local = useProviderAccountList('claude', LOCAL, syncKey, EMPTY, owner?.kind === 'local')
  const host = useHostAccountsSnapshot(owner ?? LOCAL, environmentId !== null)?.claude
  const state = owner?.kind === 'local' ? (local.accountsLoaded ? local.accounts : null) : host
  return useMemo(() => {
    // Why not a Windows server: its WSL panes keep folders the host's list doesn't name.
    if (!owner || !state || !platform || (environmentId && platform === 'win32')) {
      return null
    }
    const folder = resolveClaudePaneFolder(
      transcriptPath,
      owner.kind === 'local' ? (saved ?? []) : [],
      state,
      platform
    )
    const selectedAccountId = state.activeAccountIdsByRuntime?.host ?? state.activeAccountId
    const login = claudePaneLogin(folder, state, selectedAccountId)
    if (!login) {
      return null
    }
    return {
      login,
      owner,
      accountLabel: getClaudeAccountLabel(state, 'accountId' in login ? login.accountId : null),
      selectedLabel: getClaudeAccountLabel(state, selectedAccountId)
    }
  }, [owner, state, platform, environmentId, transcriptPath, saved])
}
