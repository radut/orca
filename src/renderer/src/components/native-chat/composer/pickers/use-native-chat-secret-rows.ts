import { useMemo } from 'react'
import type { AgentType } from '#shared/agent-status/contracts/agent-status-types'
import { getRepoExecutionHostId } from '#shared/execution-host/execution-host'
import { isFolderRepo } from '#shared/repository/repo-kind'
import { getRepoIdFromWorktreeId } from '#shared/worktree/id'
import type { SlashCommandSuggestion } from '#shared/native-chat/input/commands/native-chat-slash-commands'
import {
  nativeChatSecretReferenceToken,
  runtimeSecretNames,
  withNativeChatSecretRows
} from '#shared/native-chat/input/commands/native-chat-secret-reference'
import {
  LEADING_SLASH_TRIGGER,
  MID_PROMPT_SLASH_TRIGGER
} from '#shared/native-chat/input/composer/native-chat-picker-triggers'
import { chatWorkspaceByTabId } from '@/lib/agent-session/tab-identity/structured-chat-tab-index'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'

/** Names the agent's host injects as env vars: a git workspace whose Project is set up on that
 *  host. SSH chats and Hermes (one gateway shared across chats) get no project env, so no rows. */
function useInjectedSecretNames(agent: AgentType, worktreeId: string | null): string {
  return useAppStoreFields(['repos', 'projects', 'projectHostSetups'], (state) => {
    if (!worktreeId || agent === 'hermes') {
      return ''
    }
    const repoId = getRepoIdFromWorktreeId(worktreeId)
    const repo = state.repos.find((entry) => entry.id === repoId)
    if (!repo || isFolderRepo(repo)) {
      return ''
    }
    const hostId = getRepoExecutionHostId(repo)
    const setups = state.projectHostSetups.filter(
      (row) => row.repoId === repoId && row.hostId === hostId && row.setupState === 'ready'
    )
    if (hostId.startsWith('ssh:') || setups.length !== 1) {
      return ''
    }
    const project = state.projects.find((entry) => entry.id === setups[0]!.projectId)
    // Joined so the selector's result compares by value.
    return runtimeSecretNames(project?.config?.secretDeclarations).join('\n')
  })
}

/** Adds a `/secret:<NAME>` row per injected project secret once the slash query heads for it. */
export function useNativeChatSecretRows(args: {
  commands: readonly SlashCommandSuggestion[]
  agent: AgentType
  enabled: boolean
  terminalTabId: string
  structuredWorktreeId: string | undefined
  draft: string
  caret: number
}): readonly SlashCommandSuggestion[] {
  const { commands, agent, enabled, terminalTabId, structuredWorktreeId, draft, caret } = args
  const tabWorktreeId = useAppStoreFields(['tabsByWorktree'], (state) =>
    enabled && !structuredWorktreeId
      ? chatWorkspaceByTabId(state.tabsByWorktree, terminalTabId)
      : null
  )
  const joined = useInjectedSecretNames(
    agent,
    enabled ? (structuredWorktreeId ?? tabWorktreeId) : null
  )
  const t = useTranslate()
  const before = draft.slice(0, caret)
  const query =
    before.match(LEADING_SLASH_TRIGGER)?.[1] ?? before.match(MID_PROMPT_SLASH_TRIGGER)?.[1] ?? null
  return useMemo(
    () =>
      withNativeChatSecretRows(commands, joined ? joined.split('\n') : [], query, (name) =>
        t(
          'components.native-chat.secretPicker.description',
          'Project secret: the agent gets {{token}}, never its value',
          { token: nativeChatSecretReferenceToken(name) }
        )
      ),
    [commands, joined, query, t]
  )
}
