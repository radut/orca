import { useCallback } from 'react'
import { toast } from 'sonner'
import type { ComposerGroups } from '../composer-groups'
import type { QuickSubmitOptions } from './quick-creation-request'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import { isTuiAgentEnabled } from '../../../../../shared/agent-launch/catalog/tui-agent-selection'
import { resolveQuickCreateLinkedWorkItemPrompt } from '@/lib/work-items/linked-work-item-context'
import { settleComposerSubmit } from '@/lib/workspace/creation/composer-submit-cancellation'
import {
  formatWorkspaceCreateError,
  getWorkspaceCreateErrorToastMessage
} from '@/lib/workspace/creation/workspace-create-error-format'
import {
  startInExistingWorkspace,
  type ExistingWorkspaceRef
} from '@/lib/workspace/creation/existing-workspace/start-in-existing-workspace'

type ExistingWorkspaceStartInput = {
  workspace: ExistingWorkspaceRef
  requestedAgent: TuiAgent | null
  options?: QuickSubmitOptions
  isSubmissionCancelled: () => boolean
  resolvePendingSmartGitHubSubmit: ComposerGroups['githubSubmitResolution']['resolvePendingSmartGitHubSubmit']
  linkedWorkItem: ComposerGroups['sourceContextState']['linkedWorkItem']
  disabledTuiAgents: ComposerGroups['workspaceIdentityState']['disabledTuiAgents']
  note: string
  onStarted: () => void
  onError: ComposerGroups['asyncComposerState']['setCreateError']
}

// Module-level so React Compiler keeps compiling the hook around this try/catch.
async function runExistingWorkspaceStart(input: ExistingWorkspaceStartInput): Promise<void> {
  const { isSubmissionCancelled, requestedAgent, options } = input
  try {
    const settlement = await settleComposerSubmit(
      input.resolvePendingSmartGitHubSubmit(),
      isSubmissionCancelled
    )
    if (settlement.status === 'cancelled') {
      return
    }
    const resolution = settlement.value
    const workItem = resolution.kind === 'none' ? input.linkedWorkItem : resolution.linkedWorkItem
    const agent =
      requestedAgent && isTuiAgentEnabled(requestedAgent, input.disabledTuiAgents)
        ? requestedAgent
        : null
    const note = input.note.trim()
    const resolved = resolveQuickCreateLinkedWorkItemPrompt(agent === null ? null : workItem, note)
    const { prompt } = resolved
    // Why: no new workspace keeps the note here, so it reaches the agent as an unsent draft.
    const draftPrompt = resolved.draftPrompt ?? (agent && !prompt && note ? note : null)
    const started = startInExistingWorkspace({
      workspace: input.workspace,
      agent,
      prompt: draftPrompt ?? prompt,
      promptDelivery: draftPrompt ? 'draft' : 'auto-submit',
      launchSource: 'new_workspace_composer',
      launchChoice: options?.launchChoice,
      launchInputs: options?.launchInputs
    })
    // Why: a refused or failed launch keeps the composer open with the user's input.
    if (!started || !(await started.settled) || isSubmissionCancelled()) {
      return
    }
    input.onStarted()
  } catch (error) {
    if (!isSubmissionCancelled()) {
      const formattedError = formatWorkspaceCreateError(error)
      input.onError(formattedError)
      toast.error(getWorkspaceCreateErrorToastMessage(formattedError))
    }
  }
}

/** Starts the chosen agent and prompt in a workspace that already exists; creates nothing. */
export function useExistingWorkspaceSubmit(
  groups: Pick<
    ComposerGroups,
    | 'composerTargetStore'
    | 'runtimeTargetSelection'
    | 'sourceContextState'
    | 'workspaceIdentityState'
    | 'asyncComposerState'
    | 'githubSubmitResolution'
    | 'multipleCreateReset'
  >
) {
  const { clearNewWorkspaceDraft, isSubmissionCancelled, onCreated, persistDraft } =
    groups.composerTargetStore
  const {
    folderTargetRequiresConnection,
    isProjectGroupTarget,
    selectedRepoRequiresConnection,
    selectedTargetNeedsVisibleHost
  } = groups.runtimeTargetSelection
  const { linkedWorkItem, note } = groups.sourceContextState
  const { disabledTuiAgents } = groups.workspaceIdentityState
  const { createMultiple, setCreateError, setCreating } = groups.asyncComposerState
  const { resolvePendingSmartGitHubSubmit } = groups.githubSubmitResolution
  const { resetForNextCreate } = groups.multipleCreateReset

  const submitExistingWorkspace = useCallback(
    async (
      workspace: ExistingWorkspaceRef,
      requestedAgent: TuiAgent | null,
      options?: QuickSubmitOptions
    ): Promise<void> => {
      const blocked = isProjectGroupTarget
        ? folderTargetRequiresConnection
        : selectedRepoRequiresConnection || selectedTargetNeedsVisibleHost
      if (blocked) {
        return
      }
      setCreateError(null)
      setCreating(true)
      await runExistingWorkspaceStart({
        workspace,
        requestedAgent,
        options,
        isSubmissionCancelled,
        resolvePendingSmartGitHubSubmit,
        linkedWorkItem,
        disabledTuiAgents,
        note,
        onStarted: () => {
          if (persistDraft) {
            clearNewWorkspaceDraft()
          }
          if (createMultiple) {
            resetForNextCreate()
          } else {
            onCreated?.()
          }
        },
        onError: setCreateError
      })
      setCreating(false)
    },
    [
      clearNewWorkspaceDraft,
      createMultiple,
      disabledTuiAgents,
      folderTargetRequiresConnection,
      isProjectGroupTarget,
      isSubmissionCancelled,
      linkedWorkItem,
      note,
      onCreated,
      persistDraft,
      resetForNextCreate,
      resolvePendingSmartGitHubSubmit,
      selectedRepoRequiresConnection,
      selectedTargetNeedsVisibleHost,
      setCreateError,
      setCreating
    ]
  )

  return { submitExistingWorkspace }
}
