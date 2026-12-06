// What the bots store does to a bot's automations when the bot is removed or changes agent.
import type { Automation } from '../../shared/automations/automation-definition'
import type { Bot } from '../../shared/bot-types'
import { deleteAutomationsOfBot } from './bot-automations-removal'
import { syncBotAutomationAgents } from './bot-automation-agent-sync'

export function botAutomationHooks(deps: {
  automations: () => readonly Automation[]
  deleteAutomation: (id: string) => Promise<{ removed: boolean; id: string }>
  updateAutomation: (id: string, updates: { agentId: Bot['agent'] }) => Promise<unknown>
}) {
  return {
    deleteBotAutomations: (botId: string) =>
      deleteAutomationsOfBot(deps.automations(), botId, deps.deleteAutomation),
    botAgentChanged: (bot: Bot) =>
      void syncBotAutomationAgents(deps.automations(), bot, (id, agentId) =>
        deps.updateAutomation(id, { agentId })
      ).catch((error: unknown) => {
        console.warn("[bots] could not move the bot's automations to its new agent", error)
      })
  }
}
