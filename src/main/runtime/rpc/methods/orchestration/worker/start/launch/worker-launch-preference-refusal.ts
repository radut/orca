import { OrchestrationError } from '../../../../../../orchestration/orchestration-error'

/** Launch preferences are refused before any Task, Dispatch, worktree or terminal exists, so a corrected retry is safe. */
export function launchPreferenceRefusal(code: string, message: string): OrchestrationError {
  return new OrchestrationError(code, message, { effectsApplied: false })
}
