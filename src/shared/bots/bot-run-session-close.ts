// A bot automation run's session rule: the same one automation runs follow, with the bot's own
// Close after between its automation's choice and the host's default.
import {
  resolveRunSessionClose,
  type AutomationRunSessionClose,
  type ResolvedRunSessionClose,
  type RunSessionCloseDefaults
} from '../automations/history/automation-run-session'
import type { BotRunChatCloseAfter } from './bot-run-chat-close'

const BOT_CLOSE_AFTER_MINUTES: Record<BotRunChatCloseAfter, number> = {
  '24h': 24 * 60,
  '7d': 7 * 24 * 60,
  never: 0
}

/** The automation's own choice, else the bot's Close after (idle only), else the host's default. */
export function botRunSessionClose(
  own: AutomationRunSessionClose | undefined,
  bot: { runChatsCloseAfter?: BotRunChatCloseAfter },
  defaults: Partial<RunSessionCloseDefaults>
): ResolvedRunSessionClose {
  const botIdle = bot.runChatsCloseAfter && BOT_CLOSE_AFTER_MINUTES[bot.runChatsCloseAfter]
  return resolveRunSessionClose(
    own,
    botIdle === undefined ? defaults : { ...defaults, idleMinutes: botIdle }
  )
}
