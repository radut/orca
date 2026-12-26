import type { BotComputerAnswer } from '../../bots/links/bot-link-host-reads'
import type { Translate } from '../../i18n/mobile-i18n'
import { pairedNewBotComputers, type NewBotComputer } from '../../bots/create/new-bot-computers'
import type { HomeBots } from './home-bot-rows'

/** Runs on from Home: every computer Home knows. One without a live answer stays listed, "Checking…"
 *  while it may answer and "Offline" while it is down, and takes no bot until it answers; a stale
 *  answer can still show rows, but never authorizes creation. */
export function homeNewBotComputers(bots: HomeBots, t: Translate): NewBotComputer[] {
  const asAnswered = bots.computers.map((computer): BotComputerAnswer & { readFailed?: true } =>
    computer.mode === 'live'
      ? computer
      : {
          ...computer,
          answer: { kind: computer.mode === 'offline' ? 'unreachable' : 'unreadable' }
        }
  )
  return pairedNewBotComputers(asAnswered, (computer) => bots.labels.get(computer.key) ?? '', t)
}
