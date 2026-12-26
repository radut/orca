import { SquareTerminal } from 'lucide-react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import type { AgentConversationRow } from '../../../../../../shared/agent-conversations/agent-conversation-contracts'
import type { RuntimeTerminalSummaryWithoutPreview } from '../../../../../../shared/terminal/runtime/runtime-terminal-contracts'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../../../shared/agent-session/identity/orca-session-address-prefix'
import { parseRemoteRuntimePtyId } from '../../../../../../shared/remote-runtime/remote-runtime-pty-id'
import { chatPaneKey } from '../../../../../../shared/agent-session/view/chat-pane-address'
import { parseLegacyNumericPaneKey } from '../../../../../../shared/workspace-layout/stable-pane-id'
import type { OrchestrationAgentReference } from '../../../../../../shared/orchestration/mailbox/orchestration-agent-reference'
import type { NativeChatRoomMention } from '../native-chat-composer-types'

/** A row's `@` value with its name and workspace lowercased once, so typing never re-reads them. */
export type HostSessionSearchRow = { key: string; name: string; workspace: string }

export type HostSessionMentions = {
  chats: readonly NativeChatRoomMention[]
  terminals: readonly NativeChatRoomMention[]
  search: { chats: readonly HostSessionSearchRow[]; terminals: readonly HostSessionSearchRow[] }
  references: ReadonlyMap<string, OrchestrationAgentReference>
}

export const NO_HOST_SESSION_MENTIONS: HostSessionMentions = Object.freeze({
  chats: [],
  terminals: [],
  search: { chats: [], terminals: [] },
  references: new Map()
})

/** What one host lists when `@` opens. */
export type HostSessionLists = {
  hostKey: string
  agents: readonly AgentConversationRow[]
  terminals: readonly RuntimeTerminalSummaryWithoutPreview[]
  /** A bot's home: the bot's row names its chats. */
  isBotHome: (worktreeId: string) => boolean
}

/** The composer's own chat or terminal, which `@` leaves out; its workspace's rows lead. */
export type HostSessionSelf = {
  paneKey: string
  sessionId?: string
  ptyId: string | null
  worktreeId?: string
}

// Same workspace first, then the most recently active.
function byNearness<T>(
  rows: readonly T[],
  worktreeId: string | undefined,
  at: (row: T) => number,
  inWorktree: (row: T) => string
): T[] {
  return [...rows].sort(
    (a, b) =>
      Number(inWorktree(b) === worktreeId) - Number(inWorktree(a) === worktreeId) || at(b) - at(a)
  )
}

function searchRow(key: string, name: string, workspace: string | undefined): HostSessionSearchRow {
  return { key, name: name.toLocaleLowerCase(), workspace: (workspace ?? '').toLocaleLowerCase() }
}

// A chat's pane key names its running session, which differs from its listed ID after a /clear.
function runs(paneKey: string, sessionId: string): boolean {
  return chatPaneKey(sessionId) === paneKey
}

/** The host's other chats and terminals as `@` rows and the chips they insert. Chats in a bot's
 *  home are left out: the bot's row names them. */
export function hostSessionMentions(
  { hostKey, agents, terminals, isBotHome }: HostSessionLists,
  self: HostSessionSelf
): HostSessionMentions {
  const references = new Map<string, OrchestrationAgentReference>()
  // Every pane of the composer's own chat, by listed ID and by running session.
  const hidden = new Set<string>()
  if (self.sessionId) {
    hidden.add(self.sessionId)
  }
  const own = self.sessionId
  // A pane that runs the own session hides its chat's listed ID, so every other pane of it goes too.
  for (const row of agents) {
    if (row.orcaSessionId && (row.paneKey === self.paneKey || (own && runs(row.paneKey, own)))) {
      hidden.add(row.orcaSessionId)
    }
  }
  const chatSearch: HostSessionSearchRow[] = []
  const nearChats = byNearness(
    agents,
    self.worktreeId,
    (row) => row.updatedAt,
    (row) => row.worktreeId
  )
  const chats = nearChats.flatMap((row): NativeChatRoomMention[] => {
    const id = row.orcaSessionId
    const key = `host-chat:${id}`
    const address = `${ORCA_SESSION_ADDRESS_PREFIX}${id}`
    if (
      row.kind !== 'chat' ||
      !id ||
      references.has(key) ||
      hidden.has(id) ||
      isBotHome(row.worktreeId)
    ) {
      return []
    }
    const label = row.title || row.agent || id
    const agentType = row.agent ?? undefined
    references.set(key, { label, address, hostKey, kind: 'chat', agentType })
    chatSearch.push(searchRow(key, label, row.workspace))
    return [
      {
        key,
        name: label,
        icon: <AgentTypeIcon agentType={agentType} size={14} className="mt-0.5 size-3.5" />,
        note: row.workspace
      }
    ]
  })
  // A remote pane's PTY id wraps the host's terminal handle.
  const ownPty = self.ptyId && (parseRemoteRuntimePtyId(self.ptyId)?.handle ?? self.ptyId)
  // A terminal agent's pane key is its terminal's tab and leaf.
  const terminalAgents = new Map(
    agents.flatMap((row) =>
      row.kind === 'terminal' && row.orcaSessionId ? [[row.paneKey, row.orcaSessionId]] : []
    )
  )
  // A legacy key names the tab and a transient pane number, so it finds only a tab's sole terminal.
  // Two sessions under one tab (a stale row, or a pane closing between the two lists) name none.
  const legacyTabAgents = new Map<string, string | null>()
  for (const row of agents) {
    const legacy = row.kind === 'terminal' ? parseLegacyNumericPaneKey(row.paneKey) : null
    if (legacy && row.orcaSessionId) {
      const known = legacyTabAgents.get(legacy.tabId)
      legacyTabAgents.set(
        legacy.tabId,
        known === undefined || known === row.orcaSessionId ? row.orcaSessionId : null
      )
    }
  }
  const terminalsPerTab = new Map<string, number>()
  for (const { tabId } of terminals) {
    terminalsPerTab.set(tabId, (terminalsPerTab.get(tabId) ?? 0) + 1)
  }
  const workspaceNames = new Map(agents.map((row) => [row.worktreeId, row.workspace]))
  const terminalSearch: HostSessionSearchRow[] = []
  const nearTerminals = byNearness(
    terminals,
    self.worktreeId,
    (terminal) => terminal.lastOutputAt ?? 0,
    (terminal) => terminal.worktreeId
  )
  const shells = nearTerminals.flatMap((terminal): NativeChatRoomMention[] => {
    if (
      terminal.orphaned ||
      (ownPty && (terminal.ptyId === ownPty || terminal.handle === ownPty)) ||
      // A terminal's chat view keys its pane by the terminal's tab and leaf, also before its PTY attaches.
      `${terminal.tabId}:${terminal.leafId}` === self.paneKey
    ) {
      return []
    }
    const key = `host-terminal:${terminal.handle}`
    const label = terminal.paneTitle || terminal.title || terminal.handle
    const session =
      terminalAgents.get(`${terminal.tabId}:${terminal.leafId}`) ??
      (terminalsPerTab.get(terminal.tabId) === 1
        ? (legacyTabAgents.get(terminal.tabId) ?? undefined)
        : undefined)
    references.set(key, {
      label,
      address: terminal.handle,
      hostKey,
      kind: 'terminal',
      ...(session ? { session: `${ORCA_SESSION_ADDRESS_PREFIX}${session}` } : {})
    })
    const workspace = workspaceNames.get(terminal.worktreeId) || terminal.branch || undefined
    terminalSearch.push(searchRow(key, label, workspace))
    return [
      {
        key,
        name: label,
        icon: <SquareTerminal className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />,
        note: workspace
      }
    ]
  })
  return {
    chats,
    terminals: shells,
    search: { chats: chatSearch, terminals: terminalSearch },
    references
  }
}

/** `@` rows for a query in their listed order: names that start with it, then names that hold it,
 *  then workspaces that hold it; one pass over lowercased fields, as a host can list thousands. */
export function rankHostSessionMentions(
  rows: readonly HostSessionSearchRow[],
  query: string,
  limit: number
): string[] {
  const needle = query.trim().toLocaleLowerCase()
  const tiers: string[][] = [[], [], []]
  for (const row of rows) {
    const tier = row.name.startsWith(needle)
      ? 0
      : row.name.includes(needle)
        ? 1
        : row.workspace.includes(needle)
          ? 2
          : -1
    if (tier === 0 && tiers[0].length >= limit) {
      break
    }
    if (tier >= 0) {
      tiers[tier].push(row.key)
    }
  }
  return tiers.flat().slice(0, limit)
}
