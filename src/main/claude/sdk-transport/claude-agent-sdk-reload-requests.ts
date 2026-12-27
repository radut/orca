import type {
  ClaudeControlOptions,
  ClaudeControlQuery,
  RunControl
} from './claude-agent-sdk-control-requests'
import { missingClaudeControl } from './claude-control-request-error'

type ReloadSubtype = 'reload_skills' | 'reload_output_styles'

// The SDK's Query and the kept agent's relay answer these; older relays may not.
function requestReload(
  query: ClaudeControlQuery,
  method: 'reloadSkills' | 'reloadOutputStyles',
  subtype: ReloadSubtype
): Promise<unknown> {
  const reload: unknown = Reflect.get(query, method)
  return typeof reload === 'function'
    ? Promise.resolve(Reflect.apply(reload, query, []))
    : missingClaudeControl(subtype)
}

function listedCount(reply: unknown, field: string): number {
  const listed: unknown =
    typeof reply === 'object' && reply !== null ? Reflect.get(reply, field) : null
  return Array.isArray(listed) ? listed.length : 0
}

/** `/reload`'s requests; each resolves to how many entries the CLI lists after it. */
export function createClaudeReloadControls(run: RunControl): {
  /** Re-reads skills from disk; the CLI follows with a `commands_changed` frame. */
  reloadSkills: (options?: ClaudeControlOptions) => Promise<number>
  /** Re-reads output styles and drops the CLI's markdown scan cache. */
  reloadOutputStyles: (options?: ClaudeControlOptions) => Promise<number>
} {
  return {
    reloadSkills: (options) =>
      run(
        'reload_skills',
        (query) => requestReload(query, 'reloadSkills', 'reload_skills'),
        options?.timeoutMs
      ).then((reply) => listedCount(reply, 'skills')),
    reloadOutputStyles: (options) =>
      run(
        'reload_output_styles',
        (query) => requestReload(query, 'reloadOutputStyles', 'reload_output_styles'),
        options?.timeoutMs
      ).then((reply) => listedCount(reply, 'available_output_styles'))
  }
}
