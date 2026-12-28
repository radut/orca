// "Next that needs you": every agent, bot item and access request waiting on the owner across every host this
// window sees, oldest first; each call opens the one after the last it opened.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import {
  readRequests,
  reviewAccessRequest,
  type HostAccessRequest
} from '@/lib/bot-access-requests'
import { openBotItem } from '@/components/bots/items/opening/bot-item-open'
import { openBotHomePanelFromSidebar } from '@/components/bots/sidebar/rows/BotRow'
import { botItemsLastRead } from '@/components/bots/items/list/use-bot-items'
import {
  isLiveAccessRequest,
  readActivityInboxBots
} from '@/components/activity/inbox/activity-inbox'
import { botItemsInNeedsYou } from '@/components/activity/inbox/activity-inbox-bot-item-reads'
import {
  getActivityThreadInputs,
  readActivityThreadSnapshot
} from '@/components/activity/threads/activity-thread-projection'
import type { AgentPaneThread } from '@/components/activity/threads/activity-thread-types'
import { createActivityThreadActions } from '@/components/activity/thread-list/activity-thread-actions'
import type { Bot } from '../../../../shared/bot-types'
import type { BotItem } from '../../../../shared/bots/items/bot-items'
import type { BotItemsListRead } from '../../../../shared/bots/items/bot-item-schema'
import { nextNeedsYou } from '../../../../shared/needs-you/needs-you-queue'

export type DesktopNeedsYouEntry =
  | { kind: 'agent'; key: string; since: number; thread: AgentPaneThread }
  | { kind: 'item'; key: string; since: number; bot: Bot; item: BotItem }
  | { kind: 'access'; key: string; since: number; request: HostAccessRequest }

/** An agent asking a question or held at a permission prompt right now, as the Needs-you badge counts it. */
export function isAgentThreadWaitingOnYou(thread: AgentPaneThread): boolean {
  return thread.currentAgentState === 'waiting' || thread.currentAgentState === 'blocked'
}

export function agentNeedsYouEntries(threads: readonly AgentPaneThread[]): DesktopNeedsYouEntry[] {
  return threads.filter(isAgentThreadWaitingOnYou).map((thread) => ({
    kind: 'agent',
    key: `agent:${thread.paneKey}`,
    since: thread.currentAgentEntry?.stateStartedAt ?? thread.latestTimestamp,
    thread
  }))
}

export function accessNeedsYouEntries(
  requests: readonly HostAccessRequest[],
  now: number
): DesktopNeedsYouEntry[] {
  return requests
    .filter((request) => isLiveAccessRequest(request, now))
    .map((request) => ({
      kind: 'access',
      key: `access:${request.hostId}:${request.requestId}`,
      since: request.createdAt,
      request
    }))
}

async function botNeedsYouItems(bot: Bot, now: number): Promise<BotItem[]> {
  // A fresh read: a kept list from an Items tab closed earlier can miss answers given since.
  const read = await callBotRpc<BotItemsListRead>(bot, 'bots.items.owner.list', {
    botId: bot.id,
    person: null,
    summary: true,
    closedLimit: 1
  }).catch(() => null)
  return botItemsInNeedsYou(read?.items ?? botItemsLastRead(bot) ?? [], now).items
}

async function itemNeedsYouEntries(
  botsEnabled: boolean,
  now: number
): Promise<DesktopNeedsYouEntry[]> {
  const bots = readActivityInboxBots(botsEnabled)
  const perBot = await Promise.all(
    bots.map(async ({ bot }) =>
      (await botNeedsYouItems(bot, now)).map((item): DesktopNeedsYouEntry => ({
        kind: 'item',
        key: `item:${botRefKey(bot)}:${item.uid}`,
        since: Math.max(item.lastActivityAt, item.snoozedUntil ?? 0),
        bot,
        item
      }))
    )
  )
  return perBot.flat()
}

/** Everything waiting on the owner now, unordered. */
export async function readDesktopNeedsYou(now = Date.now()): Promise<DesktopNeedsYouEntry[]> {
  const { allThreads } = readActivityThreadSnapshot('live', getActivityThreadInputs('live'))
  const botsEnabled = selectBotsEnabled(useAppStore.getState())
  return [
    ...agentNeedsYouEntries(allThreads),
    ...(await itemNeedsYouEntries(botsEnabled, now)),
    ...(botsEnabled ? accessNeedsYouEntries(readRequests(), now) : [])
  ]
}

function openEntry(entry: DesktopNeedsYouEntry): void {
  switch (entry.kind) {
    case 'agent': {
      const store = useAppStore.getState()
      createActivityThreadActions({
        getMarkAllReadThreads: () => [],
        acknowledgeAgents: store.acknowledgeAgents,
        unacknowledgeAgents: store.unacknowledgeAgents
      }).selectThread(entry.thread)
      return
    }
    case 'item':
      openBotHomePanelFromSidebar(entry.bot, () => openBotItem(entry.bot, entry.item.uid))
      return
    case 'access':
      reviewAccessRequest(entry.request)
  }
}

let lastOpenedKey: string | null = null
let running: Promise<void> | null = null

/** Opens the next thing waiting on the owner after the last one this opened, or says nothing is waiting. */
export function openNextNeedsYou(): Promise<void> {
  // A held-down shortcut or double click must not skip one.
  running ??= readDesktopNeedsYou()
    .then((entries) => {
      const next = nextNeedsYou(entries, lastOpenedKey)
      if (!next) {
        lastOpenedKey = null
        toast.info(translate('needsYou.nothingWaiting', 'Nothing waiting on you'))
        return
      }
      lastOpenedKey = next.key
      openEntry(next)
    })
    .catch((error: unknown) => {
      console.error('[needs-you] could not read what is waiting', error)
      toast.error(translate('needsYou.readFailed', 'Could not check what is waiting on you'))
    })
    .finally(() => {
      running = null
    })
  return running
}
