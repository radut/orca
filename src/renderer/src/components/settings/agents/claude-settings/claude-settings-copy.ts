import type {
  ClaudePermissionList,
  ClaudeSettingsEditError,
  ClaudeSettingsScope
} from '../../../../../../shared/claude-settings/claude-settings-document'
import type { Translate } from '@/i18n/use-translate'

export function claudeSettingsScopeLabel(scope: ClaudeSettingsScope, t: Translate): string {
  switch (scope) {
    case 'user':
      return t('settings.claudeSettings.scopeUser', 'User')
    case 'project':
      return t('settings.claudeSettings.scopeProject', 'Project')
    case 'local':
      return t('settings.claudeSettings.scopeLocal', 'Local')
  }
}

export function claudePermissionListLabel(list: ClaudePermissionList, t: Translate): string {
  switch (list) {
    case 'allow':
      return t('settings.claudeSettings.listAllow', 'Allow')
    case 'ask':
      return t('settings.claudeSettings.listAsk', 'Ask')
    case 'deny':
      return t('settings.claudeSettings.listDeny', 'Deny')
  }
}

export function claudeSettingsEditErrorMessage(
  error: ClaudeSettingsEditError | 'changed',
  t: Translate
): string {
  switch (error) {
    case 'changed':
      return t(
        'settings.claudeSettings.errorChanged',
        'The file changed on disk. It was reloaded; try again.'
      )
    case 'invalid-json':
      return t(
        'settings.claudeSettings.errorInvalidJson',
        'This file is not valid JSON. Fix it in an editor first.'
      )
    case 'invalid-rule':
      return t(
        'settings.claudeSettings.errorInvalidRule',
        'Use a tool name, optionally with a specifier, such as Bash(npm run test:*).'
      )
    case 'duplicate-rule':
      return t('settings.claudeSettings.errorDuplicateRule', 'This rule is already in the list.')
    case 'rule-not-found':
    case 'hook-not-found':
      return t(
        'settings.claudeSettings.errorNotFound',
        'It is no longer in the file. The list was reloaded.'
      )
    case 'invalid-permissions':
      return t(
        'settings.claudeSettings.errorInvalidPermissions',
        '“permissions” in this file has an unexpected shape, so it was left unchanged.'
      )
    case 'invalid-hook':
      return t(
        'settings.claudeSettings.errorInvalidHook',
        'A hook needs an event and a command; the matcher must be one line.'
      )
    case 'invalid-hooks':
      return t(
        'settings.claudeSettings.errorInvalidHooks',
        '“hooks” in this file has an unexpected shape, so it was left unchanged.'
      )
  }
}
