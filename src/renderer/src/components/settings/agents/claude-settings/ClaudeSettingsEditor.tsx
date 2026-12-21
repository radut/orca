import { toast } from 'sonner'
import {
  CLAUDE_SETTINGS_SCOPES,
  type ClaudeSettingsEdit,
  type ClaudeSettingsScope
} from '../../../../../../shared/claude-settings/claude-settings-document'
import { useTranslate } from '@/i18n/use-translate'
import { extractIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { SettingsSubsectionHeader } from '../../form-controls/SettingsFormControls'
import { claudeSettingsEditErrorMessage, claudeSettingsScopeLabel } from './claude-settings-copy'
import { ClaudeHookRows } from './ClaudeHookRows'
import { ClaudePermissionRules } from './ClaudePermissionRules'
import type { ClaudeSettingsEditReply } from './claude-settings-scope-files'
import type { ClaudeSettingsEditRunner } from './ClaudeSettingsScopeControls'
import type {
  ClaudeSettingsScopeState,
  ClaudeSettingsScopeStates
} from './use-claude-settings-scopes'

export type ClaudeSettingsEditorProps = {
  scopes: ClaudeSettingsScopeStates
  onEdit: (scope: ClaudeSettingsScope, edit: ClaudeSettingsEdit) => Promise<ClaudeSettingsEditReply>
  /** Chooses the project whose .claude folder the project and local scopes read. */
  projectPicker: React.ReactNode
}

export function ClaudeSettingsEditor({
  scopes,
  onEdit,
  projectPicker
}: ClaudeSettingsEditorProps): React.JSX.Element {
  const t = useTranslate()
  const writableScopes = CLAUDE_SETTINGS_SCOPES.filter((scope) => {
    const state = scopes[scope]
    return state.status === 'ready' && state.view.status !== 'invalid'
  })
  const run: ClaudeSettingsEditRunner = async (scope, edit) => {
    try {
      const reply = await onEdit(scope, edit)
      if (!reply.ok) {
        toast.error(claudeSettingsEditErrorMessage(reply.error, t))
      }
      return reply.ok
    } catch (error) {
      toast.error(
        extractIpcErrorMessage(
          error,
          t('settings.claudeSettings.saveFailed', 'Could not save the settings file.')
        )
      )
      return false
    }
  }
  return (
    <div className="divide-y divide-border">
      <div className="space-y-2 py-3">
        {projectPicker}
        {CLAUDE_SETTINGS_SCOPES.map((scope) => (
          <ScopeFileLine key={scope} scope={scope} state={scopes[scope]} />
        ))}
      </div>
      <div className="py-3">
        <SettingsSubsectionHeader
          title={t('settings.claudeSettings.permissionsTitle', 'Permission rules')}
          description={t(
            'settings.claudeSettings.permissionsDescription',
            'Deny wins over ask, and ask over allow. Each rule shows the file it comes from.'
          )}
        />
        <ClaudePermissionRules scopes={scopes} writableScopes={writableScopes} run={run} />
      </div>
      <div className="py-3">
        <SettingsSubsectionHeader
          title={t('settings.claudeSettings.hooksTitle', 'Hooks')}
          description={t(
            'settings.claudeSettings.hooksDescription',
            'Commands Claude runs on this host when an event fires. The matcher picks tools by name.'
          )}
        />
        <ClaudeHookRows scopes={scopes} writableScopes={writableScopes} run={run} />
      </div>
      <ClaudeSettingsOtherKeys scopes={scopes} />
    </div>
  )
}

function ScopeFileLine({
  scope,
  state
}: {
  scope: ClaudeSettingsScope
  state: ClaudeSettingsScopeState
}): React.JSX.Element {
  const t = useTranslate()
  const note =
    state.status === 'loading'
      ? t('settings.claudeSettings.loading', 'Reading…')
      : state.status === 'no-project'
        ? t('settings.claudeSettings.noProject', 'Choose a project to edit this file.')
        : state.status === 'error'
          ? state.message
          : state.view.status === 'missing'
            ? t('settings.claudeSettings.missing', 'Not created yet; adding a rule creates it.')
            : state.view.status === 'invalid'
              ? t(
                  'settings.claudeSettings.invalid',
                  'Not valid JSON, so it is read-only here. Fix it in an editor.'
                )
              : null
  return (
    <div className="flex min-w-0 items-baseline gap-2 text-xs">
      <span className="w-14 shrink-0 font-medium">{claudeSettingsScopeLabel(scope, t)}</span>
      {state.status === 'ready' ? (
        <span className="min-w-0 truncate font-mono text-muted-foreground" title={state.path}>
          {state.path}
        </span>
      ) : null}
      {note ? (
        <span
          className={
            state.status === 'error' ||
            (state.status === 'ready' && state.view.status === 'invalid')
              ? 'text-destructive'
              : 'text-muted-foreground'
          }
        >
          {note}
        </span>
      ) : null}
    </div>
  )
}

export function ClaudeSettingsOtherKeys({
  scopes
}: {
  scopes: ClaudeSettingsScopeStates
}): React.JSX.Element | null {
  const t = useTranslate()
  const entries = CLAUDE_SETTINGS_SCOPES.flatMap((scope) => {
    const state = scopes[scope]
    return state.status === 'ready'
      ? state.view.otherKeys.map((entry) => ({ scope, ...entry }))
      : []
  })
  if (entries.length === 0) {
    return null
  }
  return (
    <div className="py-3">
      <SettingsSubsectionHeader
        title={t('settings.claudeSettings.otherTitle', 'Other settings')}
        description={t(
          'settings.claudeSettings.otherDescription',
          'Read-only. Environment values and secret-looking values are masked.'
        )}
      />
      <dl className="mt-3 space-y-2">
        {entries.map(({ scope, key, value }) => (
          <div key={`${scope}:${key}`} className="flex min-w-0 gap-3 text-xs">
            <dt className="w-40 shrink-0 truncate font-mono" title={key}>
              {key}
              <span className="ml-1.5 text-muted-foreground">
                {claudeSettingsScopeLabel(scope, t)}
              </span>
            </dt>
            <dd className="min-w-0 flex-1">
              <pre className="scrollbar-sleek max-h-40 overflow-auto font-mono whitespace-pre-wrap break-all text-muted-foreground">
                {value}
              </pre>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
