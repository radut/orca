// The preview as plain lines with a tone each; drawing decides colors and wrapping.
import type {
  AgentReadEntry,
  AgentReadResult
} from '../../../shared/agent-conversations/agent-conversation-contracts'
import type { TuiNode, TuiTree } from '../model/tui-tree'
import { STATUS_LABEL, type TuiStatus } from '../render/tui-theme'
import { cleanBranch, cleanLine, cleanLines } from '../render/tui-text-sanitize'

export type PreviewTone = 'normal' | 'heading' | 'muted' | 'role' | TuiStatus

export type PreviewLine = { text: string; tone: PreviewTone }

const ANSWER_ELSEWHERE =
  'Answer it in the Orca app or on your phone; this view does not answer approvals yet.'

function entryLines(entry: AgentReadEntry): PreviewLine[] {
  if (entry.kind === 'message') {
    const role =
      entry.role === 'user' ? 'You' : entry.role === 'assistant' ? 'Agent' : cleanLine(entry.role)
    const body = cleanLines(entry.text).map((text) => ({ text, tone: 'normal' as const }))
    const tools = (entry.tools ?? []).map((tool) => ({
      text: `  [tool ${cleanLine(tool.name)}${tool.state ? `: ${cleanLine(tool.state)}` : ''}]`,
      tone: 'muted' as const
    }))
    return [{ text: `${role}:`, tone: 'role' }, ...body, ...tools, { text: '', tone: 'normal' }]
  }
  if (entry.kind === 'tool') {
    return [
      {
        text: `[tool ${cleanLine(entry.name)}${entry.state ? `: ${cleanLine(entry.state)}` : ''}]`,
        tone: 'muted'
      }
    ]
  }
  if (entry.kind === 'error') {
    return [{ text: `Error: ${cleanLine(entry.text)}`, tone: 'waiting' }]
  }
  const asks = entry.kind === 'approval' ? 'Approval' : 'Question'
  return entry.pending
    ? [
        { text: `${asks} waiting for you:`, tone: 'waiting' },
        ...cleanLines(entry.text).map((text) => ({ text, tone: 'waiting' as const })),
        { text: ANSWER_ELSEWHERE, tone: 'muted' },
        { text: '', tone: 'normal' }
      ]
    : [{ text: `[${asks.toLowerCase()}] ${cleanLine(entry.text)}`, tone: 'muted' }]
}

export function chatPreviewLines(
  read: AgentReadResult | null,
  lastReply: string | null
): PreviewLine[] {
  if (!read) {
    return lastReply
      ? cleanLines(lastReply).map((text) => ({ text, tone: 'normal' as const }))
      : [{ text: 'No messages yet.', tone: 'muted' }]
  }
  const lines = read.entries.flatMap(entryLines)
  if (read.limited) {
    lines.unshift({
      text: 'Earlier messages are left out; open the chat to see all of it.',
      tone: 'muted'
    })
  }
  return lines.length > 0 ? lines : [{ text: 'No messages yet.', tone: 'muted' }]
}

function statusLine(status: TuiStatus): PreviewLine {
  return { text: `Status: ${STATUS_LABEL[status]}`, tone: status }
}

export function workspacePreviewLines(
  tree: TuiTree,
  node: Extract<TuiNode, { kind: 'workspace' }>
): PreviewLine[] {
  const row = node.worktree
  const lines: PreviewLine[] = [
    { text: node.label, tone: 'heading' },
    statusLine(node.status),
    {
      text: `Project: ${tree.nodes.get(node.projectKey)?.label ?? cleanLine(row.repo)}`,
      tone: 'normal'
    }
  ]
  if (row.workspaceKind === 'folder-workspace') {
    lines.push({ text: 'Folder workspace (no Git branch)', tone: 'muted' })
  } else {
    lines.push({ text: `Branch: ${cleanBranch(row.branch) || '(detached)'}`, tone: 'normal' })
  }
  if (row.linkedPR) {
    const title = row.linkedPR.title ? ` ${cleanLine(row.linkedPR.title)}` : ''
    lines.push({
      text: `PR #${row.linkedPR.number} (${cleanLine(row.linkedPR.state)})${title}`,
      tone: 'normal'
    })
  }
  lines.push({ text: `Path: ${cleanLine(row.path)}`, tone: 'muted' })
  if (row.comment) {
    lines.push({ text: `Note: ${cleanLine(row.comment)}`, tone: 'muted' })
  }
  const items = (tree.children.get(node.key) ?? []).map((key) => tree.nodes.get(key))
  lines.push({ text: '', tone: 'normal' }, { text: 'Terminals and chats', tone: 'heading' })
  if (items.length === 0) {
    lines.push({ text: 'None open. Press t for a terminal or a to start an agent.', tone: 'muted' })
  }
  for (const item of items) {
    if (!item || (item.kind !== 'terminal' && item.kind !== 'chat')) {
      continue
    }
    const kind = item.kind === 'chat' ? 'chat' : 'terminal'
    lines.push({ text: `${item.label} (${kind}): ${STATUS_LABEL[item.status]}`, tone: item.status })
    const agent = item.kind === 'chat' ? item.chat.row : item.agent
    if (item.status === 'waiting') {
      lines.push({
        text: `  Waits for you. Select it and press Enter, or answer in Orca.`,
        tone: 'muted'
      })
    }
    if (agent?.lastAssistantMessage) {
      lines.push({ text: `  ${cleanLine(agent.lastAssistantMessage)}`, tone: 'muted' })
    }
  }
  return lines
}

export function projectPreviewLines(
  tree: TuiTree,
  node: Extract<TuiNode, { kind: 'project' }>
): PreviewLine[] {
  const counts: Record<TuiStatus, number> = { waiting: 0, working: 0, done: 0, idle: 0 }
  const workspaces = tree.children.get(node.key) ?? []
  for (const key of workspaces) {
    const workspace = tree.nodes.get(key)
    if (workspace) {
      counts[workspace.status] += 1
    }
  }
  const lines: PreviewLine[] = [
    { text: node.label, tone: 'heading' },
    statusLine(node.status),
    ...(node.project.path
      ? [{ text: `Path: ${cleanLine(node.project.path)}`, tone: 'muted' as const }]
      : []),
    { text: '', tone: 'normal' },
    { text: `${workspaces.length} workspace${workspaces.length === 1 ? '' : 's'}`, tone: 'normal' }
  ]
  for (const status of ['waiting', 'working', 'done', 'idle'] as const) {
    if (counts[status] > 0) {
      lines.push({ text: `  ${counts[status]} ${STATUS_LABEL[status]}`, tone: status })
    }
  }
  if (node.project.kind !== 'folder') {
    lines.push(
      { text: '', tone: 'normal' },
      { text: 'Press c to create a workspace here.', tone: 'muted' }
    )
  }
  return lines
}
