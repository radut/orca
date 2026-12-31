// Manages Claude Code plugins and marketplaces through the `claude plugin` CLI of this host's chats.
import { homedir } from 'node:os'
import { runProcess } from '@orca/process-host'
import type {
  ClaudeAvailablePlugin,
  ClaudePluginAction,
  ClaudePluginActionResult,
  ClaudePluginInventory
} from '../../shared/claude-plugins/claude-plugin-manager-contract'
import type { AgentHostCli } from '../runtime/rpc/methods/bots/items/agent-host-cli'
import {
  parseAvailableClaudePlugins,
  parseClaudeMarketplaces,
  parseClaudePluginActionResult,
  parseInstalledClaudePlugins
} from './claude-plugin-cli-output'

const LIST_TIMEOUT_MS = 60_000
// Installs and marketplace adds clone repositories.
const ACTION_TIMEOUT_MS = 5 * 60_000

function runClaudePluginCli(cli: AgentHostCli, args: readonly string[], timeoutMs: number) {
  return runProcess({
    program: cli.command,
    args: [...cli.prefixArgs, 'plugin', ...args],
    // User-scope plugins only: the home folder has no project settings of its own.
    cwd: homedir(),
    env: cli.env,
    timeoutMs
  })
}

async function readClaudePluginList(cli: AgentHostCli, args: readonly string[]): Promise<string> {
  const run = await runClaudePluginCli(cli, args, LIST_TIMEOUT_MS)
  if (run.code === 0 && !run.timedOut) {
    return run.stdout
  }
  const failure = parseClaudePluginActionResult(run)
  throw new Error(failure.message || 'Claude Code could not list plugins.')
}

export async function listClaudePlugins(cli: AgentHostCli): Promise<ClaudePluginInventory> {
  const [installed, marketplaces] = await Promise.all([
    readClaudePluginList(cli, ['list', '--json']),
    readClaudePluginList(cli, ['marketplace', 'list', '--json'])
  ])
  return {
    installed: parseInstalledClaudePlugins(installed),
    marketplaces: parseClaudeMarketplaces(marketplaces)
  }
}

export async function listAvailableClaudePlugins(
  cli: AgentHostCli
): Promise<ClaudeAvailablePlugin[]> {
  return parseAvailableClaudePlugins(
    await readClaudePluginList(cli, ['list', '--json', '--available'])
  )
}

function claudePluginActionArgs(action: ClaudePluginAction): string[] {
  switch (action.action) {
    case 'enable':
    case 'disable':
    case 'update':
    case 'uninstall':
      return [action.action, action.pluginId, '--scope', action.scope, '--json']
    case 'install':
      return ['install', action.pluginId, '--json']
    case 'marketplace-add':
      return ['marketplace', 'add', action.source, '--json']
    case 'marketplace-remove':
      return ['marketplace', 'remove', action.name, '--json']
    case 'marketplace-update':
      return ['marketplace', 'update', action.name, '--json']
  }
}

export async function runClaudePluginAction(
  cli: AgentHostCli,
  action: ClaudePluginAction
): Promise<ClaudePluginActionResult> {
  return parseClaudePluginActionResult(
    await runClaudePluginCli(cli, claudePluginActionArgs(action), ACTION_TIMEOUT_MS)
  )
}
