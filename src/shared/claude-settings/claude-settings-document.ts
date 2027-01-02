import { getDiskBaselineSignature } from '../file-write/disk-baseline-signature'
import { maskClaudeSettingsSecrets } from './claude-settings-secret-mask'
import { isPlainRecord } from '../validation/plain-record'
import { applyHookEdit } from './claude-settings-hook-edits'

/** Refusal of a write whose file moved on since the client read it; nothing was written. */
export const CLAUDE_SETTINGS_FILE_CHANGED = 'changed' as const

export const CLAUDE_SETTINGS_SCOPES = ['user', 'project', 'local'] as const
export type ClaudeSettingsScope = (typeof CLAUDE_SETTINGS_SCOPES)[number]

export const CLAUDE_PERMISSION_LISTS = ['allow', 'ask', 'deny'] as const
export type ClaudePermissionList = (typeof CLAUDE_PERMISSION_LISTS)[number]

export const CLAUDE_HOOK_EVENTS = [
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'UserPromptSubmit',
  'Stop',
  'SubagentStop',
  'PreCompact',
  'SessionStart',
  'SessionEnd'
] as const

export type ClaudeHookEntry = { event: string; matcher: string; command: string }
export type ClaudeHookRow = ClaudeHookEntry & { type: string }

export type ClaudeSettingsView = {
  status: 'missing' | 'ok' | 'invalid'
  /** Disk signature of the text this view was read from; null while the file is missing. */
  revision: string | null
  permissions: Record<ClaudePermissionList, string[]>
  hooks: ClaudeHookRow[]
  /** Every other top-level key, secrets masked, pretty-printed. */
  otherKeys: { key: string; value: string }[]
}

export type ClaudeSettingsEdit =
  | { kind: 'permission-add'; list: ClaudePermissionList; rule: string }
  | { kind: 'permission-replace'; list: ClaudePermissionList; from: string; to: string }
  | { kind: 'permission-remove'; list: ClaudePermissionList; rule: string }
  | { kind: 'hook-add'; hook: ClaudeHookEntry }
  | { kind: 'hook-replace'; from: ClaudeHookEntry; to: ClaudeHookEntry }
  | { kind: 'hook-remove'; hook: ClaudeHookEntry }

export type ClaudeSettingsEditError =
  | 'invalid-json'
  | 'invalid-rule'
  | 'duplicate-rule'
  | 'rule-not-found'
  | 'invalid-permissions'
  | 'invalid-hook'
  | 'hook-not-found'
  | 'invalid-hooks'

export type ClaudeSettingsEditResult =
  | { ok: true; text: string }
  | { ok: false; error: ClaudeSettingsEditError }

const RULE = /^[A-Za-z][\w-]*(\(.*\))?$/
const HOOK_EVENT = /^[A-Z][A-Za-z]*$/
const MANAGED_KEYS = new Set(['permissions', 'hooks'])

function emptyPermissions(): Record<ClaudePermissionList, string[]> {
  return { allow: [], ask: [], deny: [] }
}

function parseSettings(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/, ''))
    return isPlainRecord(value) ? value : null
  } catch {
    return null
  }
}

export function readClaudeSettingsView(text: string | null): ClaudeSettingsView {
  const base: ClaudeSettingsView = {
    status: 'missing',
    revision: null,
    permissions: emptyPermissions(),
    hooks: [],
    otherKeys: []
  }
  if (text === null) {
    return base
  }
  const revision = getDiskBaselineSignature(text)
  const settings = text.trim() === '' ? {} : parseSettings(text)
  if (!settings) {
    return { ...base, status: 'invalid', revision }
  }
  const permissions = emptyPermissions()
  const rawPermissions = settings.permissions
  for (const list of CLAUDE_PERMISSION_LISTS) {
    const rules = isPlainRecord(rawPermissions) ? rawPermissions[list] : undefined
    if (Array.isArray(rules)) {
      permissions[list] = rules.filter((rule): rule is string => typeof rule === 'string')
    }
  }
  const otherKeys = Object.entries(settings)
    .filter(([key]) => !MANAGED_KEYS.has(key))
    .map(([key, value]) => ({
      key,
      value: JSON.stringify(maskClaudeSettingsSecrets(key, value), null, 2)
    }))
  if (isPlainRecord(rawPermissions)) {
    const rest = Object.fromEntries(
      Object.entries(rawPermissions).filter(
        ([key]) => !CLAUDE_PERMISSION_LISTS.some((list) => list === key)
      )
    )
    if (Object.keys(rest).length > 0) {
      otherKeys.unshift({
        key: 'permissions',
        value: JSON.stringify(maskClaudeSettingsSecrets('permissions', rest), null, 2)
      })
    }
  }
  return { status: 'ok', revision, permissions, hooks: flattenHooks(settings.hooks), otherKeys }
}

function flattenHooks(hooks: unknown): ClaudeHookRow[] {
  if (!isPlainRecord(hooks)) {
    return []
  }
  const rows: ClaudeHookRow[] = []
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) {
      continue
    }
    for (const group of groups) {
      if (!isPlainRecord(group) || !Array.isArray(group.hooks)) {
        continue
      }
      const matcher = typeof group.matcher === 'string' ? group.matcher : ''
      for (const hook of group.hooks) {
        if (!isPlainRecord(hook)) {
          continue
        }
        const type = typeof hook.type === 'string' ? hook.type : 'command'
        const body = type === 'command' ? hook.command : hook.prompt
        rows.push({ event, matcher, command: typeof body === 'string' ? body : '', type })
      }
    }
  }
  return rows
}

export function validateClaudePermissionRule(rule: string): boolean {
  return rule === rule.trim() && !/[\r\n]/.test(rule) && RULE.test(rule)
}

export function validateClaudeHookEntry(hook: ClaudeHookEntry): boolean {
  return (
    HOOK_EVENT.test(hook.event) &&
    !/[\r\n]/.test(hook.matcher) &&
    hook.matcher === hook.matcher.trim() &&
    hook.command.trim() !== ''
  )
}

function validateEdit(edit: ClaudeSettingsEdit): ClaudeSettingsEditError | null {
  switch (edit.kind) {
    case 'permission-add':
      return validateClaudePermissionRule(edit.rule) ? null : 'invalid-rule'
    case 'permission-replace':
      return validateClaudePermissionRule(edit.to) ? null : 'invalid-rule'
    case 'permission-remove':
      return null
    case 'hook-add':
      return validateClaudeHookEntry(edit.hook) ? null : 'invalid-hook'
    case 'hook-replace':
      return validateClaudeHookEntry(edit.to) ? null : 'invalid-hook'
    case 'hook-remove':
      return null
  }
}

/** Applies one edit to the file text, touching only the keys it changes; `null` text is a missing file. */
export function applyClaudeSettingsEdit(
  text: string | null,
  edit: ClaudeSettingsEdit
): ClaudeSettingsEditResult {
  const invalid = validateEdit(edit)
  if (invalid) {
    return { ok: false, error: invalid }
  }
  const settings = text === null || text.trim() === '' ? {} : parseSettings(text)
  if (!settings) {
    return { ok: false, error: 'invalid-json' }
  }
  const error =
    edit.kind === 'permission-add' ||
    edit.kind === 'permission-replace' ||
    edit.kind === 'permission-remove'
      ? applyPermissionEdit(settings, edit)
      : applyHookEdit(settings, edit)
  if (error) {
    return { ok: false, error }
  }
  return { ok: true, text: serializeLike(text, settings) }
}

function applyPermissionEdit(
  settings: Record<string, unknown>,
  edit: Extract<ClaudeSettingsEdit, { list: ClaudePermissionList }>
): ClaudeSettingsEditError | null {
  if (settings.permissions === undefined) {
    settings.permissions = {}
  }
  const permissions = settings.permissions
  if (!isPlainRecord(permissions)) {
    return 'invalid-permissions'
  }
  if (permissions[edit.list] === undefined) {
    permissions[edit.list] = []
  }
  const rules = permissions[edit.list]
  if (!Array.isArray(rules)) {
    return 'invalid-permissions'
  }
  if (edit.kind === 'permission-add') {
    if (rules.includes(edit.rule)) {
      return 'duplicate-rule'
    }
    rules.push(edit.rule)
    return null
  }
  const index = rules.indexOf(edit.kind === 'permission-replace' ? edit.from : edit.rule)
  if (index === -1) {
    return 'rule-not-found'
  }
  if (edit.kind === 'permission-remove') {
    rules.splice(index, 1)
    return null
  }
  if (edit.to !== edit.from && rules.includes(edit.to)) {
    return 'duplicate-rule'
  }
  rules[index] = edit.to
  return null
}

function serializeLike(original: string | null, settings: Record<string, unknown>): string {
  const indent = original?.match(/^[ \t]+(?=")/m)?.[0] ?? 2
  const eol = original?.includes('\r\n') ? '\r\n' : '\n'
  const body = JSON.stringify(settings, null, indent)
  const text = eol === '\n' ? body : body.replace(/\n/g, eol)
  return original === null || /\r?\n$/.test(original) || original.trim() === '' ? text + eol : text
}
