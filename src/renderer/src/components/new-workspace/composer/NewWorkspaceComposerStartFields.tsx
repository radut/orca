import React from 'react'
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
  newWorkspaceFields,
  ...props
}: NewWorkspaceComposerCardProps & {
  onNamePlainEnter: () => void
  disabled: boolean
  newWorkspaceFields: React.ReactNode
}): React.JSX.Element {
  const { existingWorkspaceScope, existingWorkspace, onExistingWorkspaceChange } = props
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
            startPage={undefined}
            onNamePlainEnter={onNamePlainEnter}
          />
        ) : null
      ) : (
        newWorkspaceFields
      )}
    </>
  )
}
