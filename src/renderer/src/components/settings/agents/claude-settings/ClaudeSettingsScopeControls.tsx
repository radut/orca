import { Pencil, Trash2 } from 'lucide-react'
import type {
  ClaudeSettingsEdit,
  ClaudeSettingsScope
} from '../../../../../../shared/claude-settings/claude-settings-document'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { SettingsBadge } from '../../form-controls/SettingsFormControls'
import { claudeSettingsScopeLabel } from './claude-settings-copy'

/** Writes one edit to a scope's file; resolves false after reporting a failure. */
export type ClaudeSettingsEditRunner = (
  scope: ClaudeSettingsScope,
  edit: ClaudeSettingsEdit
) => Promise<boolean>

export function ClaudeSettingsScopeBadge({
  scope
}: {
  scope: ClaudeSettingsScope
}): React.JSX.Element {
  const t = useTranslate()
  return <SettingsBadge tone="muted">{claudeSettingsScopeLabel(scope, t)}</SettingsBadge>
}

export function ClaudeSettingsScopeSelect({
  value,
  scopes,
  onChange
}: {
  value: ClaudeSettingsScope
  scopes: readonly ClaudeSettingsScope[]
  onChange: (scope: ClaudeSettingsScope) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const scope = scopes.find((entry) => entry === next)
        if (scope) {
          onChange(scope)
        }
      }}
    >
      <SelectTrigger
        size="sm"
        className="w-28"
        aria-label={t('settings.claudeSettings.scopeSelect', 'Settings file')}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {scopes.map((scope) => (
          <SelectItem key={scope} value={scope}>
            {claudeSettingsScopeLabel(scope, t)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export function ClaudeSettingsRowActions({
  label,
  disabled,
  onEdit,
  onRemove
}: {
  label: string
  disabled: boolean
  onEdit?: () => void
  onRemove: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {onEdit ? (
        <Button
          variant="ghost"
          size="icon-xs"
          disabled={disabled}
          onClick={onEdit}
          aria-label={t('settings.claudeSettings.editItem', 'Edit {{item}}', { item: label })}
        >
          <Pencil />
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon-xs"
        disabled={disabled}
        onClick={onRemove}
        aria-label={t('settings.claudeSettings.removeItem', 'Remove {{item}}', { item: label })}
      >
        <Trash2 />
      </Button>
    </div>
  )
}

/** Enter saves and Escape cancels an inline editor's field. */
export function inlineEditKeys(
  save: () => void,
  cancel: () => void
): (event: React.KeyboardEvent<HTMLInputElement>) => void {
  return (event) => {
    if (event.nativeEvent.isComposing) {
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      save()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
  }
}
