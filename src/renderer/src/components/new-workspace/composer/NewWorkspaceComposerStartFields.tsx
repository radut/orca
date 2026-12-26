import React from 'react'
import { ComposerMemberBaseBranchesSection } from '../branch-selection/ComposerMemberBaseBranchesSection'
import { ComposerExistingWorkspacePicker } from './ComposerExistingWorkspacePicker'
import { NewWorkspaceComposerNameSection } from './NewWorkspaceComposerNameSection'
import {
  EXISTING_WORKSPACE_NAME_OVERRIDES,
  type NewWorkspaceComposerCardProps
} from './new-workspace-composer-card-props'

/** Where the work starts: "Start in", then the name and base-branch fields a new workspace needs. */
export function NewWorkspaceComposerStartFields({
  onNamePlainEnter,
  disabled,
  ...props
}: NewWorkspaceComposerCardProps & {
  onNamePlainEnter: () => void
  disabled: boolean
}): React.JSX.Element {
  const { existingWorkspaceScope, existingWorkspace, onExistingWorkspaceChange } = props
  const projectId = props.selectedProjectId ?? props.selectedRepoProjectId ?? null
  return (
    <>
      {existingWorkspaceScope && onExistingWorkspaceChange ? (
        <ComposerExistingWorkspacePicker
          scope={existingWorkspaceScope}
          value={existingWorkspace ?? null}
          onChange={onExistingWorkspaceChange}
          disabled={disabled}
        />
      ) : null}
      {existingWorkspace ? (
        // A folder project's name field is only a workspace name, so nothing remains to pick.
        props.selectedRepoIsGit ? (
          <NewWorkspaceComposerNameSection
            {...props}
            {...EXISTING_WORKSPACE_NAME_OVERRIDES}
            onNamePlainEnter={onNamePlainEnter}
          />
        ) : null
      ) : (
        <>
          <NewWorkspaceComposerNameSection {...props} onNamePlainEnter={onNamePlainEnter} />
          <ComposerMemberBaseBranchesSection
            key={JSON.stringify([
              projectId,
              props.repoId,
              props.selectedRepoExecutionHostId,
              props.selectedEphemeralVmRecipeId
            ])}
            isVm={Boolean(props.selectedEphemeralVmRecipeId)}
            projectId={projectId}
            repoId={props.repoId}
            executionHostId={props.selectedRepoExecutionHostId}
          />
        </>
      )}
    </>
  )
}
