import {
  agentLaunchRecoveryMessage,
  notifyAgentLaunchFailure
} from '@/lib/agent-session/launch/failure/agent-launch-failure'
import type { DirectWorkItemLaunchResult } from '@/lib/workspace/creation/work-item/direct-work-item-setup'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { startFixChecksAgent } from '@/lib/source-control/checks/fix-checks-agent-launch'
import { launchWorkItemDirect } from '@/lib/workspace/creation/work-item/launch-work-item-direct'
import { buildPullRequestFixChecksPrompt } from '@/lib/source-control/checks/pull-request-fix-checks-prompt'
import type { SourceControlAiWriteTarget } from '#shared/source-control/ai/settings/source-control-ai-recipe-save'
import { buildPrAutofixPrompt } from '#shared/source-control/checks/pr-autofix-prompt'
import {
  collectFixChecksPromptDetails,
  getBrokenChecks
} from '#shared/source-control/checks/pr-checks-fix-prompt'
import { saveSourceControlAiActionRecipeForTarget } from '../../right-sidebar/source-control/ai/recipe-persistence'
import type {
  SourceControlActionRecipe,
  SourceControlLaunchActionId
} from '#shared/source-control/ai/recipes/source-control-ai-actions'
import { translate } from '@/i18n/i18n'
import type { GitHubWorkItem } from '#shared/github/work-items/work-item-types'
import type { PRCheckDetail, PRCheckRunDetails } from '#shared/github/checks/check-types'
import type { GitHubRepositoryIdentity } from '#shared/github/repositories/repository-identity'
import type { TaskSourceContext } from '#shared/work-items/task-source-context'
import { errorMessage } from '#shared/errors/error-message'

/** What the status bar asked the Checks tab to start. */
export type PRFixRequest = 'checks' | 'autofix' | null

type StoreState = ReturnType<typeof useAppStore.getState>

export async function saveFixChecksActionDefault(
  target: SourceControlAiWriteTarget,
  actionId: SourceControlLaunchActionId,
  recipe: SourceControlActionRecipe,
  updateSettings: StoreState['updateSettingsOrThrow'],
  updateRepo: StoreState['updateRepo']
): Promise<void> {
  await saveSourceControlAiActionRecipeForTarget({
    getStoreState: useAppStore.getState,
    updateSettings,
    updateRepo,
    target,
    actionId,
    recipe
  })
}

export async function startFixChecksFromDialog(args: {
  signal?: AbortSignal
  onCreateAccepted?: () => void
  onFailureNotified?: () => void
  targetRepoId: string | null
  item: GitHubWorkItem
  agent: Parameters<typeof launchWorkItemDirect>[0]['agentOverride']
  commandInput: string
  /** Omitted when CLI arguments do not apply, so the launch resolves the global Agents setting. */
  agentArgs?: string
  actionAgentArgs?: string
  sessionOptions?: Readonly<Record<string, string>>
  chatSessionOptions?: Readonly<Record<string, string>>
  preferredSurface?: 'chat'
  launchChoice?: Parameters<typeof launchWorkItemDirect>[0]['launchChoice']
  agentLaunchPreferences?: Parameters<typeof launchWorkItemDirect>[0]['agentLaunchPreferences']
  sessionOptionsYieldToAgentArgs?: true
}): Promise<DirectWorkItemLaunchResult> {
  if (!args.targetRepoId) {
    return false
  }
  let failureNotified = false
  const onFailureNotified = () => {
    failureNotified = true
    args.onFailureNotified?.()
  }
  return await launchWorkItemDirect({
    signal: args.signal,
    onCreateAccepted: args.onCreateAccepted,
    onFailureNotified,
    item: { ...args.item, repoId: args.targetRepoId, pasteContent: args.commandInput },
    repoId: args.targetRepoId,
    launchSource: 'task_page',
    telemetrySource: 'sidebar',
    promptDelivery: 'submit-after-ready',
    agentOverride: args.agent,
    agentLaunchPreferences: args.agentLaunchPreferences,
    agentArgs: args.agentArgs,
    actionAgentArgs: args.actionAgentArgs,
    ...(args.sessionOptions ? { sessionOptions: args.sessionOptions } : {}),
    ...(args.chatSessionOptions !== undefined
      ? { chatSessionOptions: args.chatSessionOptions }
      : {}),
    ...(args.launchChoice || args.preferredSurface
      ? {
          launchChoice: {
            ...args.launchChoice,
            ...(args.preferredSurface ? { preferredSurface: args.preferredSurface } : {})
          }
        }
      : {}),
    sessionOptionsYieldToAgentArgs: args.sessionOptionsYieldToAgentArgs,
    openModalFallback: () => {
      if (failureNotified) {
        return
      }
      if (args.agent) {
        notifyAgentLaunchFailure(args.agent, agentLaunchRecoveryMessage('refreshProjects'))
      } else {
        toast.error(
          translate(
            'auto.components.PullRequestPage.c4c02ea23e',
            'Unable to create a fix workspace automatically.'
          )
        )
      }
      onFailureNotified()
    }
  })
}

export async function fixBrokenPullRequestChecks(args: {
  targetRepoId: string | null
  fixingChecks: boolean
  failedChecks: PRCheckDetail[]
  item: GitHubWorkItem
  repoPath: string | null
  prRepo: GitHubRepositoryIdentity | null
  sourceContext?: TaskSourceContext | null
  list: PRCheckDetail[]
  mountedRef: { current: boolean }
  setFixingChecks: (value: boolean) => void
  setFixChecksComposerPrompt: (value: string | null) => void
}): Promise<void> {
  if (!args.targetRepoId || args.fixingChecks) {
    return
  }
  if (args.failedChecks.length === 0) {
    toast.message(
      translate('auto.components.PullRequestPage.51c65c0265', 'No broken checks to fix.')
    )
    return
  }

  args.setFixingChecks(true)
  try {
    const basePrompt = await buildPullRequestFixChecksPrompt({
      item: args.item,
      checks: args.list,
      repoId: args.targetRepoId,
      repoPath: args.repoPath,
      prRepo: args.prRepo,
      sourceContext: args.sourceContext
    })
    const started = await startFixChecksAgent({
      item: args.item,
      repoId: args.targetRepoId,
      basePrompt,
      // Loading the logs takes a moment: an agent never takes the view from someone who left the page.
      isStillOnPage: () => args.mountedRef.current,
      launchSource: 'task_page',
      telemetrySource: 'sidebar',
      onSetupRequired: () => args.setFixChecksComposerPrompt(basePrompt),
      openModalFallback: () => {
        args.setFixChecksComposerPrompt(basePrompt)
      }
    })
    if (started) {
      toast.success(
        translate(
          'auto.components.PullRequestPage.85e62c5266',
          'Started an AI agent for the broken checks.'
        )
      )
    }
  } catch (err) {
    const message = errorMessage(err)
    console.error('Failed to start fix checks agent', err)
    toast.error(
      translate(
        'auto.components.PullRequestPage.98583589c6',
        'Failed to start an AI agent for the broken checks: {{value0}}',
        { value0: message }
      )
    )
  } finally {
    args.setFixingChecks(false)
  }
}

/** Starts one agent that fixes red checks and conflicts, then re-checks after each push. */
export async function autofixPullRequest(args: {
  targetRepoId: string | null
  pending: boolean
  item: GitHubWorkItem
  list: PRCheckDetail[]
  loadDetails: (check: PRCheckDetail) => Promise<PRCheckRunDetails | null>
  mountedRef: { current: boolean }
  setPending: (value: boolean) => void
  setFixChecksComposerPrompt: (value: string | null) => void
}): Promise<void> {
  if (!args.targetRepoId || args.pending) {
    return
  }
  const hasConflicts = args.item.mergeable === 'CONFLICTING'
  if (getBrokenChecks(args.list).length === 0 && !hasConflicts) {
    toast.message(
      translate('auto.components.PullRequestPage.autofixNothing', 'No broken checks or conflicts.')
    )
    return
  }
  args.setPending(true)
  try {
    const basePrompt = buildPrAutofixPrompt({
      provider: 'github',
      reviewNumber: args.item.number,
      reviewTitle: args.item.title,
      reviewUrl: args.item.url,
      baseRefName: args.item.baseRefName,
      checks: args.list,
      checkRunDetailsByCheckKey: await collectFixChecksPromptDetails(args.list, args.loadDetails),
      hasConflicts
    })
    const started = await startFixChecksAgent({
      item: args.item,
      repoId: args.targetRepoId,
      basePrompt,
      isStillOnPage: () => args.mountedRef.current,
      launchSource: 'task_page',
      telemetrySource: 'sidebar',
      onSetupRequired: () => args.setFixChecksComposerPrompt(basePrompt),
      openModalFallback: () => args.setFixChecksComposerPrompt(basePrompt)
    })
    if (started) {
      toast.success(
        translate(
          'auto.components.PullRequestPage.autofixStarted',
          'Started an AI agent to fix CI and conflicts.'
        )
      )
    }
  } catch (err) {
    console.error('Failed to start autofix agent', err)
    toast.error(
      translate(
        'auto.components.PullRequestPage.autofixFailed',
        'Failed to start an AI agent for CI and conflicts: {{value0}}',
        { value0: err instanceof Error ? err.message : String(err) }
      )
    )
  } finally {
    args.setPending(false)
  }
}
