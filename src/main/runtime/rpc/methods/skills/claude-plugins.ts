import { ClaudePluginsRunParams } from '../../../../../shared/claude-plugins/claude-plugin-manager-contract'
import {
  listAvailableClaudePlugins,
  listClaudePlugins,
  runClaudePluginAction
} from '../../../../claude-plugins/claude-plugin-manager'
import { defineMethod } from '../../core'
import { resolveAgentHostCli } from '../bots/items/agent-host-cli'

/** Claude Code plugins of the account this host's Claude chats run on. */
export const CLAUDE_PLUGIN_METHODS = [
  defineMethod({
    name: 'claudePlugins.list',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) =>
      listClaudePlugins(await resolveAgentHostCli(runtime, 'claude'))
  }),
  defineMethod({
    name: 'claudePlugins.listAvailable',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async (_params, { runtime }) =>
      listAvailableClaudePlugins(await resolveAgentHostCli(runtime, 'claude'))
  }),
  defineMethod({
    name: 'claudePlugins.run',
    permission: 'skills-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: ClaudePluginsRunParams,
    handler: async (params, { runtime }) =>
      runClaudePluginAction(await resolveAgentHostCli(runtime, 'claude'), params)
  })
] as const
