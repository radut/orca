import { useState } from 'react'
import {
  CLAUDE_PERMISSION_LISTS,
  CLAUDE_SETTINGS_SCOPES,
  validateClaudePermissionRule,
  type ClaudePermissionList,
  type ClaudeSettingsScope
} from '../../../../../../shared/claude-settings/claude-settings-document'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '../../../ui/button'
import { Input } from '../../../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'
import { claudePermissionListLabel } from './claude-settings-copy'
import {
  ClaudeSettingsRowActions,
  ClaudeSettingsScopeBadge,
  ClaudeSettingsScopeSelect,
  inlineEditKeys,
  type ClaudeSettingsEditRunner
} from './ClaudeSettingsScopeControls'
import type { ClaudeSettingsScopeStates } from './use-claude-settings-scopes'

type ClaudePermissionRulesProps = {
  scopes: ClaudeSettingsScopeStates
  writableScopes: readonly ClaudeSettingsScope[]
  run: ClaudeSettingsEditRunner
}

export function ClaudePermissionRules({
  scopes,
  writableScopes,
  run
}: ClaudePermissionRulesProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-4 py-3">
      {CLAUDE_PERMISSION_LISTS.map((list) => {
        const rows = CLAUDE_SETTINGS_SCOPES.flatMap((scope) => {
          const state = scopes[scope]
          return state.status === 'ready'
            ? state.view.permissions[list].map((rule, index) => ({ scope, rule, index }))
            : []
        })
        return (
          <div key={list} className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">
              {claudePermissionListLabel(list, t)}
            </div>
            {rows.length === 0 ? (
              <p className="text-xs text-muted-foreground/70">
                {t('settings.claudeSettings.noRules', 'No rules')}
              </p>
            ) : (
              rows.map(({ scope, rule, index }) => (
                <PermissionRuleRow
                  key={`${scope}:${index}:${rule}`}
                  list={list}
                  scope={scope}
                  rule={rule}
                  writable={writableScopes.includes(scope)}
                  run={run}
                />
              ))
            )}
          </div>
        )
      })}
      {writableScopes.length > 0 ? (
        <AddPermissionRule writableScopes={writableScopes} run={run} />
      ) : null}
    </div>
  )
}

function PermissionRuleRow({
  list,
  scope,
  rule,
  writable,
  run
}: {
  list: ClaudePermissionList
  scope: ClaudeSettingsScope
  rule: string
  writable: boolean
  run: ClaudeSettingsEditRunner
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const submit = async (edit: Parameters<ClaudeSettingsEditRunner>[1]): Promise<void> => {
    setPending(true)
    const ok = await run(scope, edit)
    setPending(false)
    if (ok) {
      setDraft(null)
    }
  }
  const save = (): void => {
    const to = draft?.trim() ?? ''
    if (to === rule) {
      setDraft(null)
    } else if (to) {
      void submit({ kind: 'permission-replace', list, from: rule, to })
    }
  }
  return (
    <div className="flex min-h-8 items-center gap-2">
      {draft === null ? (
        <span className="min-w-0 flex-1 truncate font-mono text-xs" title={rule}>
          {rule}
        </span>
      ) : (
        <Input
          variant="code"
          className="h-8 flex-1"
          autoFocus
          value={draft}
          disabled={pending}
          aria-invalid={draft.trim() !== '' && !validateClaudePermissionRule(draft.trim())}
          aria-label={t('settings.claudeSettings.ruleInput', 'Permission rule')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={inlineEditKeys(save, () => setDraft(null))}
        />
      )}
      <ClaudeSettingsScopeBadge scope={scope} />
      <ClaudeSettingsRowActions
        label={rule}
        disabled={!writable || pending}
        onEdit={() => setDraft(rule)}
        onRemove={() => void submit({ kind: 'permission-remove', list, rule })}
      />
    </div>
  )
}

function AddPermissionRule({
  writableScopes,
  run
}: {
  writableScopes: readonly ClaudeSettingsScope[]
  run: ClaudeSettingsEditRunner
}): React.JSX.Element {
  const t = useTranslate()
  const [list, setList] = useState<ClaudePermissionList>('allow')
  const [chosenScope, setScope] = useState<ClaudeSettingsScope>(writableScopes[0])
  const scope = writableScopes.includes(chosenScope) ? chosenScope : writableScopes[0]
  const [rule, setRule] = useState('')
  const [pending, setPending] = useState(false)
  const trimmed = rule.trim()
  const valid = validateClaudePermissionRule(trimmed)
  const add = async (): Promise<void> => {
    if (!valid || pending) {
      return
    }
    setPending(true)
    const ok = await run(scope, { kind: 'permission-add', list, rule: trimmed })
    setPending(false)
    if (ok) {
      setRule('')
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <Select
        value={list}
        onValueChange={(next) => {
          const option = CLAUDE_PERMISSION_LISTS.find((entry) => entry === next)
          if (option) {
            setList(option)
          }
        }}
      >
        <SelectTrigger
          size="sm"
          className="w-24"
          aria-label={t('settings.claudeSettings.listSelect', 'Rule list')}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {CLAUDE_PERMISSION_LISTS.map((option) => (
            <SelectItem key={option} value={option}>
              {claudePermissionListLabel(option, t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <ClaudeSettingsScopeSelect value={scope} scopes={writableScopes} onChange={setScope} />
      <Input
        variant="code"
        className="h-8 min-w-48 flex-1"
        value={rule}
        disabled={pending}
        placeholder={t('settings.claudeSettings.rulePlaceholder', 'Bash(npm run test:*)')}
        aria-invalid={trimmed !== '' && !valid}
        aria-label={t('settings.claudeSettings.ruleInput', 'Permission rule')}
        onChange={(event) => setRule(event.target.value)}
        onKeyDown={inlineEditKeys(
          () => void add(),
          () => setRule('')
        )}
      />
      <Button size="sm" disabled={!valid || pending} onClick={() => void add()}>
        {t('settings.claudeSettings.addRule', 'Add rule')}
      </Button>
    </div>
  )
}
