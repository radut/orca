import type { AutomationBotLauncher, AutomationLauncher } from '../launch/automation-launch'
import type { RunTerminalRetention } from './run-terminal-retention'

/** In the automation's lane, before a run launches: close its earlier runs' sessions; a failure never blocks the run. */
export async function closeEarlierRunSessions(
  retention: RunTerminalRetention | null,
  request: Pick<Parameters<AutomationLauncher>[0], 'automation' | 'run'>
): Promise<void> {
  if (!retention) {
    return
  }
  try {
    await retention.closePreviousRuns(request.automation, request.run.id)
  } catch (error) {
    console.warn('[automations] could not close earlier run sessions:', error)
  }
}

/** A bot launcher that first closes the automation's earlier run chats, as terminal runs do. */
export function withEarlierRunChatsClosed(
  retention: () => RunTerminalRetention | null,
  launch: AutomationBotLauncher | undefined
): AutomationBotLauncher | undefined {
  if (!launch) {
    return undefined
  }
  return Object.assign(
    async (request: Parameters<AutomationBotLauncher>[0]) => {
      await closeEarlierRunSessions(retention(), request)
      return launch(request)
    },
    { prepare: launch.prepare }
  )
}
