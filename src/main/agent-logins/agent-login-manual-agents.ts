// Agents Orca launches whose login is not one file Orca can copy: shown with the reason, switched
// by signing in again (or through Orca's own accounts for them).
import type { AgentLoginUnsupportedReason } from '../../shared/agent-logins/agent-login-slot-types'
import { TUI_AGENT_DISPLAY_NAMES } from '../../shared/agent-launch/catalog/tui-agent-display-names'
import type { TuiAgent } from '../../shared/agent-launch/catalog/tui-agent'

export type AgentLoginManualAgent = {
  agent: string
  name: string
  reason: AgentLoginUnsupportedReason
}

const MANUAL: readonly [TuiAgent, AgentLoginUnsupportedReason][] = [
  ['claude-agent-teams', 'follows-claude'],
  // Newer cursor-agent keeps its token in the OS keychain (Orca's Cursor usage reader).
  ['cursor', 'keychain'],
  // Copilot CLI stores its token in the keychain; its plaintext fallback shares app state.
  ['copilot', 'keychain'],
  ['goose', 'keychain'],
  // Orca's own Antigravity and Devin accounts already switch these.
  ['antigravity', 'own-accounts'],
  ['devin', 'own-accounts'],
  // Kept in a database with the agent's other data.
  ['kiro', 'database'],
  ['opencode2', 'database'],
  // Keys sit inside the general configuration.
  ['crush', 'mixed-config'],
  ['aider', 'mixed-config'],
  // No documented single login file yet; add one by its path if you know it.
  ['droid', 'unknown-location'],
  ['qoder', 'unknown-location'],
  ['qoder-cn', 'unknown-location'],
  ['codebuddy', 'unknown-location'],
  ['openclaude', 'unknown-location'],
  ['trae', 'unknown-location'],
  ['rovo', 'unknown-location'],
  ['openclaw', 'unknown-location'],
  ['command-code', 'unknown-location'],
  ['continue', 'unknown-location'],
  ['autohand', 'unknown-location'],
  ['freebuff', 'unknown-location'],
  ['ante', 'unknown-location'],
  ['prime-agent', 'unknown-location'],
  ['dsh', 'unknown-location'],
  ['jcode', 'unknown-location'],
  ['muse', 'unknown-location']
]

export const AGENT_LOGIN_MANUAL_AGENTS: readonly AgentLoginManualAgent[] = MANUAL.map(
  ([agent, reason]) => ({ agent, name: TUI_AGENT_DISPLAY_NAMES[agent], reason })
)
