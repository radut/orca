import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import {
  existingWorkspaceScopeKey,
  type ExistingWorkspaceRef,
  type ExistingWorkspaceScope
} from '@/lib/workspace/creation/existing-workspace/start-in-existing-workspace'
import type { ComposerGroups } from '../composer-groups'

/** Which existing workspaces the composer offers, and the pick when it still belongs to that set. */
export function resolveExistingWorkspaceTarget(
  groups: Pick<
    ComposerGroups,
    'initialTargetState' | 'runtimeTargetSelection' | 'asyncComposerState'
  >
): {
  scope: ExistingWorkspaceScope | null
  existingWorkspace: ExistingWorkspaceRef | null
  setExistingWorkspace: (next: ExistingWorkspaceRef | null) => void
} {
  const { selectedProjectGroup } = groups.initialTargetState
  const {
    ephemeralVmsEnabled,
    isProjectGroupTarget,
    selectedEphemeralVmRecipeId,
    selectedRepo,
    selectedRepoExecutionHostId
  } = groups.runtimeTargetSelection
  const { existingWorkspaceChoice, setExistingWorkspaceChoice } = groups.asyncComposerState
  let scope: ExistingWorkspaceScope | null = null
  if (isProjectGroupTarget) {
    scope = selectedProjectGroup
      ? {
          kind: 'project-group',
          projectGroupId: selectedProjectGroup.id,
          hostId: getRepoExecutionHostId(selectedProjectGroup)
        }
      : null
  } else if (
    selectedRepo &&
    selectedRepoExecutionHostId &&
    // A VM recipe always provisions a fresh machine.
    !(ephemeralVmsEnabled && selectedEphemeralVmRecipeId)
  ) {
    scope = { kind: 'repo', repoId: selectedRepo.id, hostId: selectedRepoExecutionHostId }
  }
  const scopeKey = existingWorkspaceScopeKey(scope)
  // Why keyed: switching project or host falls back to a new workspace instead of a stale pick.
  const existingWorkspace =
    existingWorkspaceChoice && existingWorkspaceChoice.scopeKey === scopeKey
      ? existingWorkspaceChoice.workspace
      : null
  return {
    scope,
    existingWorkspace,
    setExistingWorkspace: (next) =>
      setExistingWorkspaceChoice(next && scopeKey ? { scopeKey, workspace: next } : null)
  }
}
