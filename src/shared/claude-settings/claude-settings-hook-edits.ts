import type {
  ClaudeHookEntry,
  ClaudeSettingsEdit,
  ClaudeSettingsEditError
} from './claude-settings-document'
import { isPlainObject } from './claude-settings-secret-mask'

export function applyHookEdit(
  settings: Record<string, unknown>,
  edit: Extract<ClaudeSettingsEdit, { kind: 'hook-add' | 'hook-replace' | 'hook-remove' }>
): ClaudeSettingsEditError | null {
  if (settings.hooks === undefined) {
    settings.hooks = {}
  }
  const hooks = settings.hooks
  if (!isPlainObject(hooks)) {
    return 'invalid-hooks'
  }
  if (edit.kind === 'hook-add') {
    return addHook(hooks, edit.hook)
  }
  const ref = edit.kind === 'hook-replace' ? edit.from : edit.hook
  const found = findCommandHook(hooks, ref)
  if (!found) {
    return 'hook-not-found'
  }
  if (
    edit.kind === 'hook-replace' &&
    edit.to.event === ref.event &&
    edit.to.matcher === ref.matcher
  ) {
    found.group.hooks[found.index] = { ...found.hook, command: edit.to.command }
    return null
  }
  found.group.hooks.splice(found.index, 1)
  if (found.group.hooks.length === 0) {
    found.groups.splice(found.groups.indexOf(found.group), 1)
  }
  if (found.groups.length === 0) {
    delete hooks[ref.event]
  }
  // A moved hook keeps its other fields, such as its timeout.
  return edit.kind === 'hook-replace'
    ? addHook(hooks, edit.to, { ...found.hook, command: edit.to.command })
    : null
}

type HookGroup = Record<string, unknown> & { hooks: unknown[] }

function addHook(
  hooks: Record<string, unknown>,
  hook: ClaudeHookEntry,
  entry: Record<string, unknown> = { type: 'command', command: hook.command }
): ClaudeSettingsEditError | null {
  if (hooks[hook.event] === undefined) {
    hooks[hook.event] = []
  }
  const groups = hooks[hook.event]
  if (!Array.isArray(groups)) {
    return 'invalid-hooks'
  }
  const group = groups.find((candidate): candidate is HookGroup =>
    isHookGroup(candidate, hook.matcher)
  )
  if (group) {
    group.hooks.push(entry)
  } else {
    groups.push(hook.matcher ? { matcher: hook.matcher, hooks: [entry] } : { hooks: [entry] })
  }
  return null
}

function isHookGroup(value: unknown, matcher: string): value is HookGroup {
  return (
    isPlainObject(value) &&
    Array.isArray(value.hooks) &&
    (typeof value.matcher === 'string' ? value.matcher : '') === matcher
  )
}

function findCommandHook(
  hooks: Record<string, unknown>,
  ref: ClaudeHookEntry
): { groups: unknown[]; group: HookGroup; index: number; hook: Record<string, unknown> } | null {
  const groups = hooks[ref.event]
  if (!Array.isArray(groups)) {
    return null
  }
  for (const group of groups) {
    if (!isHookGroup(group, ref.matcher)) {
      continue
    }
    for (const [index, hook] of group.hooks.entries()) {
      if (
        isPlainObject(hook) &&
        (hook.type === undefined || hook.type === 'command') &&
        hook.command === ref.command
      ) {
        return { groups, group, index, hook }
      }
    }
  }
  return null
}
