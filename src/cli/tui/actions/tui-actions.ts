import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
// What the action keys do. Creating reuses the CLI's own handlers and runtime calls; nothing here
// deletes, changes settings, or answers an approval.
import type { RuntimeClient } from '../../runtime/client'
import type { TuiDialog } from '../model/tui-state'
import type { TuiNode, TuiTree } from '../model/tui-tree'
import type { AgentSendResult } from '#shared/agent-conversations/agent-conversation-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '#shared/agent-session/identity/orca-session-address-prefix'
import { listEnabledAgents } from '../../agents/installed-agents'
import {
  callAgentLaunch,
  getAgentLaunchCapabilities,
  readCliAgentLaunch
} from '../../agents/agent-launch-request'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import { runCliCommand } from './tui-outside-screen'
import { openTuiItem } from './tui-open-item'
import { stopChatTurn, stopTerminalAgent } from './tui-stop-turn'
import { errorMessage } from '#shared/errors/error-message'

export type TuiActionHost = {
  client: () => RuntimeClient
  cwd: string
  tree: () => TuiTree
  openDialog: (dialog: TuiDialog) => void
  notify: (text: string, tone?: 'info' | 'error') => void
  outside: <T>(body: () => Promise<T>) => Promise<T>
  refresh: () => Promise<void>
  select: (key: string) => void
}

function workspaceOf(tree: TuiTree, node: TuiNode) {
  const key =
    node.kind === 'workspace' ? node.key : node.kind === 'project' ? null : node.workspaceKey
  const workspace = key ? tree.nodes.get(key) : undefined
  return workspace?.kind === 'workspace' ? workspace : null
}

function projectOf(tree: TuiTree, node: TuiNode) {
  if (node.kind === 'project') {
    return node
  }
  const workspace = workspaceOf(tree, node)
  const project = workspace ? tree.nodes.get(workspace.projectKey) : undefined
  return project?.kind === 'project' ? project : null
}

function failed(host: TuiActionHost, error: unknown): void {
  host.notify(errorMessage(error), 'error')
}

export function canCreateWorkspace(tree: TuiTree, node: TuiNode | null): boolean {
  const project = node ? projectOf(tree, node) : null
  return project !== null && project.project.kind !== 'folder'
}

export function createWorkspace(host: TuiActionHost, node: TuiNode): void {
  const project = projectOf(host.tree(), node)
  if (!project || project.project.kind === 'folder') {
    host.notify('Select a Git project first; a folder project has one workspace.', 'error')
    return
  }
  host.openDialog({
    kind: 'input',
    title: 'Create workspace',
    prompt: `New workspace in ${project.label}:`,
    value: '',
    hint: 'Name, also used for the branch. Enter creates it, Esc cancels.',
    onSubmit: (name) => {
      if (!name.trim()) {
        return
      }
      void host
        .outside(() =>
          runCliCommand(
            ['worktree', 'create'],
            [
              ['repo', `id:${project.project.id}`],
              ['name', name.trim()],
              ['no-parent', true]
            ],
            { client: host.client(), cwd: host.cwd }
          )
        )
        .then(() => host.refresh())
        .catch((error: unknown) => failed(host, error))
    }
  })
}

export async function newTerminal(host: TuiActionHost, node: TuiNode): Promise<void> {
  const workspace = workspaceOf(host.tree(), node)
  if (!workspace) {
    host.notify('Select a workspace first.', 'error')
    return
  }
  try {
    const created = await host
      .client()
      .call<Extract<RpcResultByMethod['terminal.create'], { terminal: unknown }>>(
        'terminal.create',
        {
          worktree: `id:${workspace.worktree.worktreeId}`,
          focus: false
        }
      )
    host.notify(`Opened a terminal in ${workspace.label}.`)
    await host.refresh()
    host.select(`t:${created.result.terminal.handle}`)
  } catch (error) {
    failed(host, error)
  }
}

export async function startAgent(host: TuiActionHost, node: TuiNode): Promise<void> {
  const workspace = workspaceOf(host.tree(), node)
  if (!workspace) {
    host.notify('Select a workspace first.', 'error')
    return
  }
  const client = host.client()
  let agents: string[]
  try {
    agents = (await listEnabledAgents(client)).result.agents.map((agent) => agent.id)
  } catch (error) {
    failed(host, error)
    return
  }
  if (agents.length === 0) {
    host.notify('No enabled agents are installed on this host.', 'error')
    return
  }
  host.openDialog({
    kind: 'choose',
    title: `Start an agent in ${workspace.label}`,
    choices: agents.map((agent) => ({ label: agent, value: agent })),
    selected: 0,
    onChoose: (agent) => {
      if (!isTuiAgent(agent)) {
        return
      }
      void launch(host, client, workspace.worktree.worktreeId, agent)
    }
  })
}

async function launch(
  host: TuiActionHost,
  client: RuntimeClient,
  worktreeId: string,
  agent: string
) {
  try {
    if (!isTuiAgent(agent)) {
      return
    }
    const capabilities = await getAgentLaunchCapabilities(client)
    if (!capabilities) {
      host.notify('This Orca host cannot start agents from the CLI. Update Orca there.', 'error')
      return
    }
    const request = readCliAgentLaunch(new Map(), agent, { createsWorktree: false })
    const result = await callAgentLaunch(
      client,
      request,
      { target: { kind: 'existing', worktree: `id:${worktreeId}` }, presentation: 'background' },
      capabilities
    )
    const outcome = result.result.outcome
    host.notify(`Started ${agent}.`)
    await host.refresh()
    host.select(outcome.kind === 'structured' ? `c:${outcome.sessionId}` : `t:${outcome.handle}`)
  } catch (error) {
    failed(host, error)
  }
}

export function sendMessage(host: TuiActionHost, node: TuiNode): void {
  if (node.kind !== 'chat') {
    host.notify('Select a chat to send it a message.', 'error')
    return
  }
  const { orcaSessionId } = node.chat
  if (!orcaSessionId) {
    host.notify('This chat has no Orca session ID yet; try again in a moment.', 'error')
    return
  }
  host.openDialog({
    kind: 'input',
    title: 'Send message',
    prompt: `To ${node.label}:`,
    value: '',
    hint: 'Enter sends; a running turn gets it queued. Esc cancels.',
    onSubmit: (text) => {
      if (!text.trim()) {
        return
      }
      void host
        .client()
        .call<AgentSendResult>('agent.send', {
          id: `${ORCA_SESSION_ADDRESS_PREFIX}${orcaSessionId}`,
          text
        })
        .then((response) => {
          const result = response.result
          if (result.status === 'refused') {
            host.notify(result.message, 'error')
          } else {
            host.notify(
              result.receipt.delivery === 'admitted_queued'
                ? 'Queued; it goes in when the running turn ends.'
                : 'Message sent.'
            )
          }
          return host.refresh()
        })
        .catch((error: unknown) => failed(host, error))
    }
  })
}

/** Only a working turn: on a waiting one, Stop or Escape could answer the approval it shows. */
export function canStop(node: TuiNode | null): boolean {
  return (
    (node?.kind === 'chat' || (node?.kind === 'terminal' && node.agent !== null)) &&
    node.status === 'working'
  )
}

export function stopTurn(host: TuiActionHost, node: TuiNode): void {
  if (!canStop(node) || (node.kind !== 'chat' && node.kind !== 'terminal')) {
    host.notify('Only a working agent can be stopped here.', 'error')
    return
  }
  host.openDialog({
    kind: 'confirm',
    title: 'Stop the running turn?',
    message: [
      `${node.label} will stop what it is doing now.`,
      node.kind === 'chat' ? 'Queued messages stay queued.' : 'Orca sends it the Escape key.'
    ],
    onYes: () => void confirmStop(host, node.key)
  })
}

async function confirmStop(host: TuiActionHost, key: string): Promise<void> {
  try {
    // The status may have moved on while the question was open; decide on a fresh read.
    await host.refresh()
    const node = host.tree().nodes.get(key) ?? null
    if (!node || !canStop(node) || (node.kind !== 'chat' && node.kind !== 'terminal')) {
      host.notify('It is no longer working, so nothing was stopped.', 'error')
      return
    }
    const client = host.client()
    host.notify(
      node.kind === 'chat'
        ? await stopChatTurn(client, node.chat.sessionId)
        : await stopTerminalAgent(client, node.terminal.handle)
    )
    await host.refresh()
  } catch (error) {
    failed(host, error)
  }
}

export async function openItem(host: TuiActionHost, node: TuiNode): Promise<void> {
  if (node.kind !== 'terminal' && node.kind !== 'chat') {
    return
  }
  const target =
    node.kind === 'terminal'
      ? { kind: 'terminal' as const, handle: node.terminal.handle, title: node.label }
      : {
          kind: 'chat' as const,
          sessionId: node.chat.sessionId,
          orcaSessionId: node.chat.orcaSessionId,
          title: node.label
        }
  try {
    await host.outside(() => openTuiItem(target, { client: host.client(), cwd: host.cwd }))
  } catch (error) {
    failed(host, error)
  }
  await host.refresh().catch(() => {})
}
