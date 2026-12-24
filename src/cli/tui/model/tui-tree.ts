// Projects > workspaces > terminals and chats, with one status each, built from a snapshot.
import type {
  RuntimeWorktreeAgentRow,
  RuntimeWorktreePsSummary
} from '../../../shared/worktree/catalog/runtime-worktree-contracts'
import type { RuntimeTerminalSummaryWithoutPreview } from '../../../shared/terminal/runtime/runtime-terminal-contracts'
import { parsePaneKey } from '../../../shared/workspace-layout/stable-pane-id'
import { structuredAgentSessionIdFromTabId } from '../../../shared/agent-session/view/structured-agent-session-tab-id'
import type { TuiSnapshot, TuiProject } from '../data/tui-snapshot'
import type { TuiStatus } from '../render/tui-theme'
import { cleanBranch, cleanLine } from '../render/tui-text-sanitize'

export type TuiChat = {
  sessionId: string
  orcaSessionId: string | null
  row: RuntimeWorktreeAgentRow
}

export type TuiNode =
  | { kind: 'project'; key: string; label: string; status: TuiStatus; project: TuiProject }
  | {
      kind: 'workspace'
      key: string
      label: string
      status: TuiStatus
      worktree: RuntimeWorktreePsSummary
      projectKey: string
    }
  | {
      kind: 'terminal'
      key: string
      label: string
      status: TuiStatus
      terminal: RuntimeTerminalSummaryWithoutPreview
      agent: RuntimeWorktreeAgentRow | null
      workspaceKey: string
    }
  | {
      kind: 'chat'
      key: string
      label: string
      status: TuiStatus
      chat: TuiChat
      workspaceKey: string
    }

export type TuiTree = {
  nodes: Map<string, TuiNode>
  /** Child keys in display order; the root's key is ''. */
  children: Map<string, string[]>
  parent: Map<string, string>
}

const STATUS_RANK: Record<TuiStatus, number> = { waiting: 3, working: 2, done: 1, idle: 0 }

const AGENT_STATUS: Record<RuntimeWorktreeAgentRow['state'], TuiStatus> = {
  working: 'working',
  blocked: 'waiting',
  waiting: 'waiting',
  done: 'done'
}

export function agentStatus(row: Pick<RuntimeWorktreeAgentRow, 'state'>): TuiStatus {
  // A newer host may report a state this build does not know.
  return AGENT_STATUS[row.state] ?? 'idle'
}

export function mostUrgent(statuses: Iterable<TuiStatus>): TuiStatus {
  let best: TuiStatus = 'idle'
  for (const status of statuses) {
    if (STATUS_RANK[status] > STATUS_RANK[best]) {
      best = status
    }
  }
  return best
}

function workspaceOwnStatus(row: RuntimeWorktreePsSummary): TuiStatus {
  if (row.status === 'permission') {
    return 'waiting'
  }
  return row.status === 'working' ? 'working' : row.status === 'done' ? 'done' : 'idle'
}

function paneKeyOf(terminal: RuntimeTerminalSummaryWithoutPreview): string {
  return `${terminal.tabId}:${terminal.leafId}`
}

function terminalLabel(
  terminal: RuntimeTerminalSummaryWithoutPreview,
  agent: RuntimeWorktreeAgentRow | null
) {
  const title = cleanLine(terminal.paneTitle ?? terminal.title ?? '')
  const agentName = agent ? cleanLine(agent.conversationName ?? agent.agentType ?? '') : ''
  return title || agentName || 'Terminal'
}

export function buildTuiTree(snapshot: TuiSnapshot): TuiTree {
  const nodes = new Map<string, TuiNode>()
  const children = new Map<string, string[]>([['', []]])
  const parent = new Map<string, string>()
  const add = (node: TuiNode, parentKey: string) => {
    nodes.set(node.key, node)
    parent.set(node.key, parentKey)
    children.get(parentKey)?.push(node.key)
    children.set(node.key, [])
  }
  const terminalsByWorktree = new Map<string, RuntimeTerminalSummaryWithoutPreview[]>()
  for (const terminal of snapshot.terminals) {
    const list = terminalsByWorktree.get(terminal.worktreeId) ?? []
    list.push(terminal)
    terminalsByWorktree.set(terminal.worktreeId, list)
  }
  const projectKeys = new Map<string, string>()
  for (const project of snapshot.projects) {
    const key = `p:${project.id}`
    projectKeys.set(project.id, key)
    add(
      {
        kind: 'project',
        key,
        label: cleanLine(project.displayName) || 'Project',
        status: 'idle',
        project
      },
      ''
    )
  }
  for (const worktree of snapshot.worktrees) {
    let projectKey = projectKeys.get(worktree.repoId)
    if (!projectKey) {
      projectKey = `p:${worktree.repoId}`
      projectKeys.set(worktree.repoId, projectKey)
      const project = { id: worktree.repoId, displayName: worktree.repo, path: '' }
      add(
        {
          kind: 'project',
          key: projectKey,
          label: cleanLine(worktree.repo) || 'Project',
          status: 'idle',
          project
        },
        ''
      )
    }
    const workspaceKey = `w:${worktree.worktreeId}`
    add(
      {
        kind: 'workspace',
        key: workspaceKey,
        label: cleanLine(worktree.displayName) || cleanBranch(worktree.branch) || 'Workspace',
        status: workspaceOwnStatus(worktree),
        worktree,
        projectKey
      },
      projectKey
    )
    const agentsByPane = new Map(worktree.agents.map((row) => [row.paneKey, row]))
    for (const terminal of terminalsByWorktree.get(worktree.worktreeId) ?? []) {
      const agent = agentsByPane.get(paneKeyOf(terminal)) ?? null
      add(
        {
          kind: 'terminal',
          key: `t:${terminal.handle}`,
          label: terminalLabel(terminal, agent),
          status: agent ? agentStatus(agent) : 'idle',
          terminal,
          agent,
          workspaceKey
        },
        workspaceKey
      )
    }
    for (const row of worktree.agents) {
      // A chat's pane key is `<tabId>:<leafId>`; its tab ID carries the session ID.
      const sessionId = structuredAgentSessionIdFromTabId(
        parsePaneKey(row.paneKey)?.tabId ?? row.paneKey
      )
      if (!sessionId) {
        continue
      }
      const name = cleanLine(
        row.conversationName ?? row.displayName ?? row.taskTitle ?? row.agentType ?? ''
      )
      add(
        {
          kind: 'chat',
          key: `c:${sessionId}`,
          label: name || 'Chat',
          status: agentStatus(row),
          chat: { sessionId, orcaSessionId: row.orcaSessionId ?? null, row },
          workspaceKey
        },
        workspaceKey
      )
    }
  }
  rollUpStatuses(nodes, children)
  return { nodes, children, parent }
}

function rollUpStatuses(nodes: Map<string, TuiNode>, children: Map<string, string[]>): void {
  for (const projectKey of children.get('') ?? []) {
    const projectStatuses: TuiStatus[] = []
    for (const workspaceKey of children.get(projectKey) ?? []) {
      const workspace = nodes.get(workspaceKey)
      if (!workspace) {
        continue
      }
      const below = (children.get(workspaceKey) ?? []).map(
        (key) => nodes.get(key)?.status ?? 'idle'
      )
      workspace.status = mostUrgent([workspace.status, ...below])
      projectStatuses.push(workspace.status)
    }
    const project = nodes.get(projectKey)
    if (project) {
      project.status = mostUrgent(projectStatuses)
    }
  }
}
