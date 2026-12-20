import {
  applyClaudeSettingsEdit,
  CLAUDE_SETTINGS_FILE_CHANGED,
  readClaudeSettingsView,
  type ClaudeSettingsEdit,
  type ClaudeSettingsScope,
  type ClaudeSettingsView
} from '../../../../../../shared/claude-settings/claude-settings-document'
import { getDiskBaselineSignature } from '../../../../../../shared/file-write/disk-baseline-signature'
import {
  isConfirmedFileNotFoundError,
  missingOrIdenticalPrecondition
} from '../../../../../../shared/file-write/file-write-disk-precondition'
import type {
  ClaudeUserSettingsEditReply,
  ClaudeUserSettingsRead
} from '../../../../../../shared/rpc-contract/claude-settings/claude-user-settings-params'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { readWorktreeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import {
  createRuntimePath,
  writeRuntimeFile
} from '@/runtime/files/mutations/runtime-file-mutation-client'
import { captureDirectSshMutationExpectation } from '@/runtime/hosts/ssh/ssh-mutation-expectation'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { joinPath } from '@/lib/path'
import { useAppStore } from '@/store/index'

export type ClaudeProjectFiles = {
  fileContext: RuntimeFileOperationArgs
  rootPath: string
  runtimeEnvironmentId: string | null
}

export type ClaudeSettingsFile = { path: string; view: ClaudeSettingsView }
export type ClaudeSettingsEditReply = ClaudeUserSettingsEditReply

export const CLAUDE_PROJECT_SETTINGS_FILES: Record<Exclude<ClaudeSettingsScope, 'user'>, string> = {
  project: 'settings.json',
  local: 'settings.local.json'
}

export function claudeProjectSettingsPath(
  rootPath: string,
  scope: Exclude<ClaudeSettingsScope, 'user'>
): string {
  return joinPath(rootPath, `.claude/${CLAUDE_PROJECT_SETTINGS_FILES[scope]}`)
}

export function readClaudeUserSettingsFile(
  target: RuntimeClientTarget
): Promise<ClaudeUserSettingsRead> {
  return callRuntimeRpc<ClaudeUserSettingsRead>(target, 'claudeSettings.readUser', null)
}

export function editClaudeUserSettingsFile(
  target: RuntimeClientTarget,
  revision: string | null,
  edit: ClaudeSettingsEdit
): Promise<ClaudeSettingsEditReply> {
  return callRuntimeRpc<ClaudeSettingsEditReply>(target, 'claudeSettings.editUser', {
    revision,
    edit
  })
}

async function readProjectText(files: ClaudeProjectFiles, path: string): Promise<string | null> {
  try {
    const result = await readWorktreeFileContent(files.fileContext, path)
    if (result.isBinary) {
      throw new Error('Not a text file')
    }
    return result.content
  } catch (error) {
    if (isConfirmedFileNotFoundError(error)) {
      return null
    }
    throw error
  }
}

export async function readClaudeProjectSettingsFile(
  files: ClaudeProjectFiles,
  scope: Exclude<ClaudeSettingsScope, 'user'>
): Promise<ClaudeSettingsFile> {
  const path = claudeProjectSettingsPath(files.rootPath, scope)
  return { path, view: readClaudeSettingsView(await readProjectText(files, path)) }
}

/** Applies the edit to the file as it is on disk now, refusing if it moved on since `revision`. */
export async function editClaudeProjectSettingsFile(
  files: ClaudeProjectFiles,
  scope: Exclude<ClaudeSettingsScope, 'user'>,
  revision: string | null,
  edit: ClaudeSettingsEdit
): Promise<ClaudeSettingsEditReply> {
  const path = claudeProjectSettingsPath(files.rootPath, scope)
  const current = await readProjectText(files, path)
  if ((current === null ? null : getDiskBaselineSignature(current)) !== revision) {
    return { ok: false, error: CLAUDE_SETTINGS_FILE_CHANGED }
  }
  const result = applyClaudeSettingsEdit(current, edit)
  if (!result.ok) {
    return result
  }
  const { fileContext } = files
  if (current === null) {
    // Already there is fine; any real failure surfaces from the write below.
    await createRuntimePath(fileContext, joinPath(files.rootPath, '.claude'), 'directory').catch(
      () => undefined
    )
  }
  const sshExpectation = fileContext.connectionId
    ? captureDirectSshMutationExpectation(
        useAppStore.getState(),
        fileContext.connectionId,
        files.runtimeEnvironmentId
      )
    : {}
  const written = await writeRuntimeFile(
    { ...fileContext, ...sshExpectation },
    path,
    result.text,
    undefined,
    current === null
      ? missingOrIdenticalPrecondition(result.text)
      : { expectedSignature: getDiskBaselineSignature(current) }
  )
  if (!written.ok) {
    return { ok: false, error: CLAUDE_SETTINGS_FILE_CHANGED }
  }
  return { ok: true, path, view: readClaudeSettingsView(result.text) }
}
