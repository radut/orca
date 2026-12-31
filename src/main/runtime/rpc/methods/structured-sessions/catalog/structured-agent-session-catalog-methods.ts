import { STRUCTURED_AGENT_SESSION_ACCOUNT_USAGE_METHODS } from './structured-agent-session-account-usage'
import { STRUCTURED_AGENT_SESSION_SIGN_IN_ENV_METHODS } from './structured-agent-session-sign-in-env'
import { STRUCTURED_AGENT_SESSION_MCP_METHODS } from './structured-agent-session-mcp'
import { STRUCTURED_AGENT_SESSION_MCP_APP_METHODS } from './structured-agent-session-mcp-app'
import { STRUCTURED_AGENT_SESSION_SKILL_RELOAD_METHODS } from './structured-agent-session-skill-reload'

/** Account, sign-in, MCP and skill-reload calls on a running chat, in registry order. */
export const STRUCTURED_AGENT_SESSION_CATALOG_METHODS = [
  ...STRUCTURED_AGENT_SESSION_ACCOUNT_USAGE_METHODS,
  ...STRUCTURED_AGENT_SESSION_SIGN_IN_ENV_METHODS,
  ...STRUCTURED_AGENT_SESSION_MCP_METHODS,
  ...STRUCTURED_AGENT_SESSION_MCP_APP_METHODS,
  ...STRUCTURED_AGENT_SESSION_SKILL_RELOAD_METHODS
]
