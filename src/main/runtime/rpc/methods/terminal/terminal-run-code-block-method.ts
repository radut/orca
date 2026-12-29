import { randomUUID } from 'node:crypto'
import { defineMethod, type RpcContext } from '../../core'
import {
  TerminalCodeBlockRunSupport,
  TerminalRunCodeBlock
} from '../../../../../shared/rpc-contract/terminal/terminal-unary-params'
import { codeBlockRunHostCommand } from '../../../../../shared/code-block-terminal-run-request'
import {
  resolveStartupShell,
  type AgentStartupShell
} from '../../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { resolveLocalWindowsAgentStartupShell } from '../../../../../shared/shell/launch/windows-terminal-shell'
import { agentLaunchPlatformForScope } from '../../../terminal/launch/agent-launch-scope-runtime'

/** The shell a new terminal in `worktree` opens on this host, as Play's run would get it. */
async function workspaceTerminalShell(
  runtime: RpcContext['runtime'],
  worktree: string,
  // A Play press may start a stopped WSL distro, as its terminal would; the check before Play shows never does.
  options: { wslUserAct: true } | { readOnly: true }
): Promise<AgentStartupShell> {
  const store = runtime.parts.host.requireStore()
  const workspace = await runtime.parts.catalog.resolveTerminalWorkspaceLaunchScope(
    worktree,
    undefined,
    options
  )
  const platform = agentLaunchPlatformForScope(store, workspace)
  return resolveStartupShell(
    platform,
    resolveLocalWindowsAgentStartupShell({
      platform,
      isRemote: Boolean(workspace.connectionId),
      terminalWindowsShell: store.getSettings().terminalWindowsShell
    })
  )
}

export const TERMINAL_RUN_CODE_BLOCK_METHODS = [
  defineMethod({
    name: 'terminal.codeBlockRunSupport',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalCodeBlockRunSupport,
    handler: async (params, { runtime }) => ({
      supported:
        (await workspaceTerminalShell(runtime, params.worktree, { readOnly: true })) === 'posix'
    })
  }),
  defineMethod({
    name: 'terminal.runCodeBlock',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'execution-host', teammate: 'refused' },
    params: TerminalRunCodeBlock,
    handler: async (params, { runtime }) => {
      // Per run and made here, so neither the block nor the client can end its read early.
      const mark = `__orca_run_${randomUUID().replaceAll('-', '')}`
      const command = codeBlockRunHostCommand(
        { script: params.script, shell: params.shell },
        await workspaceTerminalShell(runtime, params.worktree, { wslUserAct: true }),
        mark
      )
      const terminal = await runtime.parts.launches.createTerminal(params.worktree, {
        wslUserAct: true,
        command,
        startupCommandDelivery: 'shell-ready',
        title: 'Code block',
        focus: false,
        activate: false,
        presentation: 'background'
      })
      // A local desktop views the run's PTY by its id for Interact; others go through the handle.
      return { terminal: { handle: terminal.handle, ptyId: terminal.ptyId ?? null }, mark }
    }
  })
]
