import type { launchAutomationChatAgent } from './automation-chat-agent-launch'
import type { launchAutomationTerminalAgent } from './automation-terminal-launch'
import type { automationRunSetupSkip } from './automation-run-setup-skip'

/** The chat launcher's modules, loaded on its first launch. */
export type ChatLaunchDeps = {
  launchAutomationChatAgent: typeof launchAutomationChatAgent
  automationRunSetupSkip: typeof automationRunSetupSkip
}

/** The terminal launcher's modules, loaded on its first launch. */
export type TerminalLaunchDeps = {
  launchAutomationTerminalAgent: typeof launchAutomationTerminalAgent
  automationRunSetupSkip: typeof automationRunSetupSkip
}
