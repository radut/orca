import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store/index'
import { focusTerminalTabSurface } from '@/lib/pane-manager/pane-focus/focus-terminal-tab-surface'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { settleAgentTabLaunch } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab-host-agents'
import { directLaunchSurfaceRequest } from '@/lib/workspace/creation/work-item/launch-work-item-direct-preflight'
import type { WorktreeCreationRequest } from '@/lib/workspace/creation/pending-worktree-creation'
import { reportAgentWorkspaceActivation } from '@/lib/workspace/activation/worktree-activation-outcome'
import { activateAndRevealWorkspaceWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { LaunchSource } from '../../../../../../shared/telemetry/schemas/telemetry-property-schemas'

/** A workspace that already exists on a host; `id` is a worktree id or a folder workspace key. */
export type ExistingWorkspaceRef = { id: string; hostId: ExecutionHostId }

/** The workspaces the composer may offer: one repo's checkouts or one project group's folder workspaces, on one host. */
export type ExistingWorkspaceScope =
  | { kind: 'repo'; repoId: string; hostId: ExecutionHostId }
  | { kind: 'project-group'; projectGroupId: string; hostId: ExecutionHostId }

export function existingWorkspaceScopeKey(scope: ExistingWorkspaceScope | null): string | null {
  if (!scope) {
    return null
  }
  return JSON.stringify([
    scope.kind,
    scope.kind === 'repo' ? scope.repoId : scope.projectGroupId,
    scope.hostId
  ])
}

function isLaunchableWorkspace(ref: ExistingWorkspaceRef): boolean {
  const workspace = useAppStore.getState().getKnownWorktreeById(ref.id, ref.hostId)
  return Boolean(workspace && !workspace.isArchived && !workspace.isBare)
}

/** Opens a new tab in a workspace that already exists; never creates, switches or resets a branch. */
export function startInExistingWorkspace({
  workspace,
  agent,
  prompt,
  promptDelivery,
  launchSource,
  launchChoice,
  launchInputs
}: {
  workspace: ExistingWorkspaceRef
  agent: TuiAgent | null
  prompt: string
  promptDelivery: 'auto-submit' | 'draft'
  launchSource: LaunchSource
  launchChoice?: Parameters<typeof directLaunchSurfaceRequest>[0]
  launchInputs?: WorktreeCreationRequest['launchInputs']
}): { settled: Promise<boolean> } | null {
  const missingMessage = translate(
    'auto.lib.startInExistingWorkspace.missing',
    'That workspace is no longer available. Choose another one.'
  )
  if (!isLaunchableWorkspace(workspace)) {
    toast.error(missingMessage)
    return null
  }
  const revealOptions = {
    executionHostId: workspace.hostId,
    navigationIntent: 'user-open' as const
  }

  if (!agent) {
    const revealed = activateAndRevealWorkspaceWithOutcome(workspace.id, revealOptions)
    if ('opened' in revealed) {
      return { settled: Promise.resolve(true) }
    }
    if (!revealed.refused.failureNotified) {
      toast.error(missingMessage)
    }
    return null
  }

  const result = launchAgentInNewTabWithOutcome({
    ...launchInputs,
    requestId: createNonSecureContextUuid(),
    agent,
    worktreeId: workspace.id,
    workspaceExecutionHostId: workspace.hostId,
    prompt,
    promptDelivery,
    launchSource,
    ...directLaunchSurfaceRequest(launchChoice),
    beforeSurfaceOpen: () => {
      // Why: the launcher owns the new surface, so revealing must not seed a sibling shell.
      const revealed = activateAndRevealWorkspaceWithOutcome(workspace.id, {
        ...revealOptions,
        providesInitialSurface: true
      })
      return reportAgentWorkspaceActivation(revealed, agent, missingMessage)
    }
  })
  if (!result || 'refused' in result) {
    return null
  }
  if (result.surface.kind === 'local-terminal') {
    focusTerminalTabSurface(result.surface.tabId)
  }
  // Why: wait only for the surface to open; prompt delivery reports its own failures.
  const settled = settleAgentTabLaunch(result)
    .then((settlement) => settlement.kind === 'terminal' || settlement.kind === 'structured')
    .catch(() => false)
  return { settled }
}
