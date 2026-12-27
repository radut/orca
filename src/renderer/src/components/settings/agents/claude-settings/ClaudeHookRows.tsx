import { useState } from 'react'
import {
  CLAUDE_HOOK_EVENTS,
  CLAUDE_SETTINGS_SCOPES,
  validateClaudeHookEntry,
  type ClaudeHookEntry,
  type ClaudeHookRow,
  type ClaudeSettingsScope
} from '../../../../../../shared/claude-settings/claude-settings-document'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { SettingsBadge } from '../../form-controls/SettingsFormControls'
import {
  ClaudeSettingsRowActions,
  ClaudeSettingsScopeBadge,
  ClaudeSettingsScopeSelect,
  inlineEditKeys,
  type ClaudeSettingsEditRunner
} from './ClaudeSettingsScopeControls'
import type { ClaudeSettingsScopeStates } from './use-claude-settings-scopes'

const EMPTY_HOOK: ClaudeHookEntry = { event: 'PreToolUse', matcher: '', command: '' }

export function ClaudeHookRows({
  scopes,
  writableScopes,
  run
}: {
  scopes: ClaudeSettingsScopeStates
  writableScopes: readonly ClaudeSettingsScope[]
  run: ClaudeSettingsEditRunner
}): React.JSX.Element {
  const t = useTranslate()
  const rows = CLAUDE_SETTINGS_SCOPES.flatMap((scope) => {
    const state = scopes[scope]
    return state.status === 'ready'
      ? state.view.hooks.map((hook, index) => ({ scope, hook, index }))
      : []
  })
  return (
    <div className="space-y-1 py-3">
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground/70">
          {t('settings.claudeSettings.noHooks', 'No hooks')}
        </p>
      ) : (
        rows.map(({ scope, hook, index }) => (
          <HookRow
            key={`${scope}:${index}:${hook.event}:${hook.matcher}:${hook.command}`}
            scope={scope}
            hook={hook}
            writable={writableScopes.includes(scope)}
            run={run}
          />
        ))
      )}
      {writableScopes.length > 0 ? <AddHook writableScopes={writableScopes} run={run} /> : null}
    </div>
  )
}

function HookRow({
  scope,
  hook,
  writable,
  run
}: {
  scope: ClaudeSettingsScope
  hook: ClaudeHookRow
  writable: boolean
  run: ClaudeSettingsEditRunner
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState<ClaudeHookEntry | null>(null)
  const [pending, setPending] = useState(false)
  const ref: ClaudeHookEntry = { event: hook.event, matcher: hook.matcher, command: hook.command }
  const isCommand = hook.type === 'command'
  const submit = async (edit: Parameters<ClaudeSettingsEditRunner>[1]): Promise<void> => {
    setPending(true)
    const ok = await run(scope, edit)
    setPending(false)
    if (ok) {
      setDraft(null)
    }
  }
  if (draft) {
    return (
      <HookFields
        value={draft}
        onChange={setDraft}
        disabled={pending}
        onSave={() => void submit({ kind: 'hook-replace', from: ref, to: trimHook(draft) })}
        onCancel={() => setDraft(null)}
        saveLabel={t('settings.claudeSettings.save', 'Save')}
      />
    )
  }
  return (
    <div className="flex min-h-8 items-center gap-2">
      <SettingsBadge>{hook.event}</SettingsBadge>
      {hook.matcher ? (
        <span className="shrink-0 font-mono text-xs text-muted-foreground">{hook.matcher}</span>
      ) : null}
      <span className="min-w-0 flex-1 truncate font-mono text-xs" title={hook.command}>
        {isCommand ? hook.command : `${hook.type}: ${hook.command}`}
      </span>
      <ClaudeSettingsScopeBadge scope={scope} />
      {isCommand ? (
        <ClaudeSettingsRowActions
          label={hook.command}
          disabled={!writable || pending}
          onEdit={() => setDraft(ref)}
          onRemove={() => void submit({ kind: 'hook-remove', hook: ref })}
        />
      ) : null}
    </div>
  )
}

function AddHook({
  writableScopes,
  run
}: {
  writableScopes: readonly ClaudeSettingsScope[]
  run: ClaudeSettingsEditRunner
}): React.JSX.Element {
  const t = useTranslate()
  const [chosenScope, setScope] = useState<ClaudeSettingsScope>(writableScopes[0])
  const scope = writableScopes.includes(chosenScope) ? chosenScope : writableScopes[0]
  const [draft, setDraft] = useState<ClaudeHookEntry>(EMPTY_HOOK)
  const [pending, setPending] = useState(false)
  const add = async (): Promise<void> => {
    const hook = trimHook(draft)
    if (!validateClaudeHookEntry(hook) || pending) {
      return
    }
    setPending(true)
    const ok = await run(scope, { kind: 'hook-add', hook })
    setPending(false)
    if (ok) {
      setDraft({ ...EMPTY_HOOK, event: draft.event })
    }
  }
  return (
    <div className="pt-2">
      <HookFields
        leading={
          <ClaudeSettingsScopeSelect value={scope} scopes={writableScopes} onChange={setScope} />
        }
        value={draft}
        onChange={setDraft}
        disabled={pending}
        onSave={() => void add()}
        onCancel={() => setDraft(EMPTY_HOOK)}
        saveLabel={t('settings.claudeSettings.addHook', 'Add hook')}
      />
    </div>
  )
}

function HookFields({
  leading,
  value,
  onChange,
  disabled,
  onSave,
  onCancel,
  saveLabel
}: {
  leading?: React.ReactNode
  value: ClaudeHookEntry
  onChange: (value: ClaudeHookEntry) => void
  disabled: boolean
  onSave: () => void
  onCancel: () => void
  saveLabel: string
}): React.JSX.Element {
  const t = useTranslate()
  const keys = inlineEditKeys(onSave, onCancel)
  const valid = validateClaudeHookEntry(trimHook(value))
  const events: readonly string[] = CLAUDE_HOOK_EVENTS.some((event) => event === value.event)
    ? CLAUDE_HOOK_EVENTS
    : [value.event, ...CLAUDE_HOOK_EVENTS]
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      {leading}
      <Select
        value={value.event}
        disabled={disabled}
        onValueChange={(event) => onChange({ ...value, event })}
      >
        <SelectTrigger
          size="sm"
          className="w-36"
          aria-label={t('settings.claudeSettings.hookEvent', 'Hook event')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {events.map((event) => (
            <SelectItem key={event} value={event}>
              {event}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        variant="code"
        className="h-8 w-32"
        value={value.matcher}
        disabled={disabled}
        placeholder={t('settings.claudeSettings.hookMatcher', 'Matcher')}
        aria-label={t('settings.claudeSettings.hookMatcher', 'Matcher')}
        onChange={(event) => onChange({ ...value, matcher: event.target.value })}
        onKeyDown={keys}
      />
      <Input
        variant="code"
        className="h-8 min-w-48 flex-1"
        value={value.command}
        disabled={disabled}
        placeholder={t('settings.claudeSettings.hookCommand', 'Command')}
        aria-label={t('settings.claudeSettings.hookCommand', 'Command')}
        onChange={(event) => onChange({ ...value, command: event.target.value })}
        onKeyDown={keys}
      />
      <Button size="sm" disabled={!valid || disabled} onClick={onSave}>
        {saveLabel}
      </Button>
    </div>
  )
}

function trimHook(hook: ClaudeHookEntry): ClaudeHookEntry {
  return { event: hook.event, matcher: hook.matcher.trim(), command: hook.command.trim() }
}
