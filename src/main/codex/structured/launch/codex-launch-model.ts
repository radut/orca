import type { CodexStructuredLaunch } from '../session-lifecycle/codex-structured-session-state'

export function withLaunchModel(
  resolved: CodexStructuredLaunch,
  options: Readonly<Record<string, string>> | undefined
): CodexStructuredLaunch {
  if (options === undefined) {
    return resolved
  }
  const { model: _savedNextModel, ...settings } = resolved
  return { ...settings, ...(options.model ? { model: options.model } : {}) }
}
