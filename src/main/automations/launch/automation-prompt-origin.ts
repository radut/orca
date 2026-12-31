import type { Automation } from '#shared/automations/automation-definition'
import { withOrcaPromptOrigin } from '#shared/agent-session/prompt-origin/orca-prompt-origin'

/** A run's prompt as sent: led by Orca's origin line, so no prompt hook reads it as typed. */
export function automationPromptWithOrigin(
  automation: Pick<Automation, 'name' | 'prompt'>
): string {
  return withOrcaPromptOrigin(automation.prompt, { kind: 'automation', name: automation.name })
}
