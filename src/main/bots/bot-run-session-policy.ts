// Which run session rule a bot's run chat follows on this host: its run's automation, its bot, then
// the host's automation run defaults.
import type { Bot } from '../../shared/bot-types'
import type { ResolvedRunSessionClose } from '../../shared/automations/history/automation-run-session'
import { botRunSessionClose } from '../../shared/bots/bot-run-session-close'
import type { Store } from '../persistence/loading-store/store'

type PolicyStore = Pick<Store, 'getSettings' | 'listAutomations' | 'listAutomationRuns'>

function hostDefaults(store: PolicyStore) {
  const settings = store.getSettings()
  return {
    idleMinutes: settings.automationRunIdleCloseMinutes,
    waitingMinutes: settings.automationRunWaitingCloseMinutes
  }
}

/** The rule for the run chat `sessionId` (its /clear root) of `bot`. */
export function botRunChatSessionClose(
  store: PolicyStore,
  bot: Pick<Bot, 'runChatsCloseAfter'>,
  sessionId: string
): ResolvedRunSessionClose {
  const run = store.listAutomationRuns().find((entry) => entry.chatSessionId === sessionId)
  const automation = run
    ? store.listAutomations().find((entry) => entry.id === run.automationId)
    : undefined
  return botRunSessionClose(automation?.runSessionClose, bot, hostDefaults(store))
}

/** Changes whenever a rule above may have. */
export function botRunChatPolicyKey(store: PolicyStore): string {
  return JSON.stringify([
    hostDefaults(store),
    store
      .listAutomations()
      .flatMap((automation) =>
        automation.bot ? [[automation.id, automation.runSessionClose ?? null]] : []
      )
  ])
}
