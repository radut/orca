import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CLAUDE_SETTINGS_FILE_CHANGED,
  type ClaudeSettingsEdit,
  type ClaudeSettingsScope
} from '../../../../../../shared/claude-settings/claude-settings-document'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { extractIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { useMountedRef } from '@/hooks/useMountedRef'
import {
  editClaudeProjectSettingsFile,
  editClaudeUserSettingsFile,
  readClaudeProjectSettingsFile,
  readClaudeUserSettingsFile,
  type ClaudeProjectFiles,
  type ClaudeSettingsEditReply,
  type ClaudeSettingsFile
} from './claude-settings-scope-files'

export type ClaudeSettingsScopeState =
  | { status: 'loading' }
  | { status: 'no-project' }
  | { status: 'error'; message: string }
  | ({ status: 'ready' } & ClaudeSettingsFile)

export type ClaudeSettingsScopeStates = Record<ClaudeSettingsScope, ClaudeSettingsScopeState>

const LOADING: ClaudeSettingsScopeStates = {
  user: { status: 'loading' },
  project: { status: 'loading' },
  local: { status: 'loading' }
}

function readScope(
  target: RuntimeClientTarget,
  project: ClaudeProjectFiles | null,
  scope: ClaudeSettingsScope
): Promise<ClaudeSettingsFile> | null {
  if (scope === 'user') {
    return readClaudeUserSettingsFile(target)
  }
  return project ? readClaudeProjectSettingsFile(project, scope) : null
}

export function useClaudeSettingsScopes(
  target: RuntimeClientTarget,
  project: ClaudeProjectFiles | null
) {
  const [scopes, setScopes] = useState<ClaudeSettingsScopeStates>(LOADING)
  const generationsRef = useRef<Record<ClaudeSettingsScope, number>>({
    user: 0,
    project: 0,
    local: 0
  })
  const mountedRef = useMountedRef()

  const load = useCallback(
    (only?: ClaudeSettingsScope): void => {
      const scopeNames: ClaudeSettingsScope[] = only ? [only] : ['user', 'project', 'local']
      for (const scope of scopeNames) {
        const generation = ++generationsRef.current[scope]
        const read = readScope(target, project, scope)
        const settle = (state: ClaudeSettingsScopeState): void => {
          if (mountedRef.current && generationsRef.current[scope] === generation) {
            setScopes((current) => ({ ...current, [scope]: state }))
          }
        }
        if (!read) {
          settle({ status: 'no-project' })
          continue
        }
        settle({ status: 'loading' })
        read.then(
          (file) => settle({ status: 'ready', ...file }),
          (error: unknown) =>
            settle({ status: 'error', message: extractIpcErrorMessage(error, String(error)) })
        )
      }
    },
    [mountedRef, project, target]
  )

  useEffect(() => {
    load()
  }, [load])

  const edit = useCallback(
    async (
      scope: ClaudeSettingsScope,
      change: ClaudeSettingsEdit
    ): Promise<ClaudeSettingsEditReply> => {
      const state = scopes[scope]
      if (state.status !== 'ready') {
        return { ok: false, error: CLAUDE_SETTINGS_FILE_CHANGED }
      }
      const reply =
        scope === 'user'
          ? await editClaudeUserSettingsFile(target, state.view.revision, change)
          : project
            ? await editClaudeProjectSettingsFile(project, scope, state.view.revision, change)
            : ({ ok: false, error: CLAUDE_SETTINGS_FILE_CHANGED } satisfies ClaudeSettingsEditReply)
      if (!mountedRef.current) {
        return reply
      }
      if (reply.ok) {
        generationsRef.current[scope]++
        setScopes((current) => ({
          ...current,
          [scope]: { status: 'ready', path: reply.path, view: reply.view }
        }))
      } else if (
        reply.error === CLAUDE_SETTINGS_FILE_CHANGED ||
        reply.error === 'rule-not-found' ||
        reply.error === 'hook-not-found'
      ) {
        load(scope)
      }
      return reply
    },
    [load, mountedRef, project, scopes, target]
  )

  return { scopes, edit, reload: load }
}
