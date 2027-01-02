import type { CodexStructuredLaunch } from '../session-lifecycle/codex-structured-session-state'
import { withCodexThreadModel } from './codex-thread-model-selection'

export function withLaunchModel(
  resolved: CodexStructuredLaunch,
  options: Readonly<Record<string, string>> | undefined
): CodexStructuredLaunch {
  if (options === undefined) {
    return resolved
  }
  return withCodexThreadModel(resolved, options.model)
}
