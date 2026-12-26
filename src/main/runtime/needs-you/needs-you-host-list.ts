// This host's "Needs you" list: the same waiting agents, Needs you items and access requests its phone badge counts.
import type { AgentStatusIpcPayload } from '../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { ConnectorAccessRequest } from '../../../shared/connector-bot-access-contract'
import type { NeedsYouHostEntry } from '../../../shared/needs-you/needs-you-queue'
import { folderWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import type { BotItemRecord } from '../../bots/items/bot-items-schema'
import type { BotItemListQuery } from '../../bots/items/bot-items-reads'
import { latestOwnHostAgentRow, WaitingPanesTracker } from '../push/waiting-panes-tracker'
import { isHostListAgentPane } from '../terminal/records/pty-audience'
import { botItemPaneKey } from '../../../shared/bots/chats/bot-notification-pane-keys'

const MAX_ITEMS_PER_BOT = 200
const TITLE_MAX = 200

export type NeedsYouHostSource = {
  getAgentStatusSnapshotFn: (() => AgentStatusIpcPayload[]) | null
  /** How the badge places a row: absent, by the row's own workspace. */
  agentTransitions?: {
    isHostListRow: (row: AgentStatusIpcPayload) => boolean
    worktreeIdOf: (row: AgentStatusIpcPayload) => string | null
  }
  bots?: {
    enabled: () => boolean
    list: () => readonly { id: string; name: string; folderWorkspaceId: string }[]
  }
  botItems: {
    existingStore: () => Promise<{
      list: (query: BotItemListQuery) => Promise<{ items: BotItemRecord[] }>
    } | null>
  }
  botAccessWatch: {
    list: () => Promise<{ ok: true; value: ConnectorAccessRequest[] } | { ok: false }>
  } | null
}

function worktreeOf(worktreeId: string | null): { worktreeId?: string } {
  return worktreeId ? { worktreeId } : {}
}

function firstLine(text: string | undefined): string {
  const line = (text ?? '').split('\n').find((part) => part.trim().length > 0) ?? ''
  const trimmed = line.trim()
  return trimmed.length > TITLE_MAX ? `${trimmed.slice(0, TITLE_MAX - 1)}…` : trimmed
}

function agentEntries(source: NeedsYouHostSource, now: number): NeedsYouHostEntry[] {
  const rows = source.getAgentStatusSnapshotFn?.() ?? []
  const placed = source.agentTransitions
  const isHostList = placed
    ? (row: AgentStatusIpcPayload) => placed.isHostListRow(row)
    : (row: AgentStatusIpcPayload) => isHostListAgentPane(row.paneKey, row.worktreeId)
  // The badge's own placement and freshness rules decide which waiting panes count.
  const waiting = new WaitingPanesTracker()
  waiting.seed(rows, now, isHostList)
  const byPane = new Map<string, AgentStatusIpcPayload[]>()
  for (const row of rows) {
    if (waiting.hasPane(row.paneKey) && !waiting.isUnverifiedPane(row.paneKey)) {
      byPane.set(row.paneKey, [...(byPane.get(row.paneKey) ?? []), row])
    }
  }
  const entries: NeedsYouHostEntry[] = []
  for (const [paneKey, paneRows] of byPane) {
    const row = latestOwnHostAgentRow(paneRows, isHostList)
    if (!row || (row.state !== 'waiting' && row.state !== 'blocked')) {
      continue
    }
    entries.push({
      key: `agent:${paneKey}`,
      kind: 'agent',
      since: row.stateStartedAt,
      title: firstLine(row.interactivePrompt) || firstLine(row.prompt),
      state: row.state,
      ...(row.agentType ? { agentType: row.agentType } : {}),
      ...worktreeOf(placed ? placed.worktreeIdOf(row) : (row.worktreeId ?? null)),
      paneKey,
      ...(row.terminalHandle ? { terminalHandle: row.terminalHandle } : {})
    })
  }
  return entries
}

async function itemEntries(source: NeedsYouHostSource, now: number): Promise<NeedsYouHostEntry[]> {
  const bots = source.bots?.enabled() ? source.bots.list() : []
  const store = bots.length > 0 ? await source.botItems.existingStore() : null
  if (!store) {
    return []
  }
  const perBot = await Promise.all(
    bots.map(async (bot) => {
      // The owner's own items, as the badge counts them; a snoozed item waits until it wakes.
      const { items } = await store.list({
        botId: bot.id,
        statuses: ['needs_you'],
        actsForAccounts: null,
        order: 'asc',
        skipCounts: true,
        limit: MAX_ITEMS_PER_BOT
      })
      return items
        .filter((item) => item.snoozedUntil === null || item.snoozedUntil <= now)
        .map((item): NeedsYouHostEntry => ({
          key: `item:${item.uid}`,
          kind: 'item',
          since: Math.max(item.lastActivityAt, item.snoozedUntil ?? 0),
          title: firstLine(item.title),
          worktreeId: folderWorkspaceKey(bot.folderWorkspaceId),
          paneKey: botItemPaneKey(item.uid),
          botId: bot.id,
          botName: bot.name,
          itemUid: item.uid,
          itemNumber: item.number
        }))
    })
  )
  return perBot.flat()
}

async function accessEntries(
  source: NeedsYouHostSource,
  now: number
): Promise<NeedsYouHostEntry[]> {
  if (!source.botAccessWatch || !source.bots?.enabled()) {
    return []
  }
  const listed = await source.botAccessWatch.list()
  if (!listed.ok) {
    return []
  }
  const bots = new Map(source.bots.list().map((bot) => [bot.id, bot]))
  return listed.value
    .filter((request) => request.expiresAt > now)
    .map((request) => {
      const bot = bots.get(request.botId)
      return {
        key: `access:${request.requestId}`,
        kind: 'access' as const,
        since: request.createdAt,
        title: firstLine(request.requester.name || request.requester.handle),
        ...(bot
          ? { worktreeId: folderWorkspaceKey(bot.folderWorkspaceId), botName: bot.name }
          : {}),
        botId: request.botId,
        accessRequestId: request.requestId
      }
    })
}

/** Everything on this host waiting on its owner, unordered; callers order with `orderNeedsYou`. */
export async function listNeedsYouOnHost(
  source: NeedsYouHostSource,
  now = Date.now()
): Promise<NeedsYouHostEntry[]> {
  const [items, access] = await Promise.all([itemEntries(source, now), accessEntries(source, now)])
  return [...agentEntries(source, now), ...items, ...access]
}
