import { useEffect, useMemo, useState, type ContextType } from 'react'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'
import { readBots, readBotsEnabled } from '@/lib/bot-catalog'
import { findBotByWorkspace } from '@/components/bots/workspaces/bot-workspace'
import {
  hostSessionTarget,
  hostSessionTargetKey,
  readHostSessionLists
} from './native-chat-host-session-lists'
import type { NativeChatMentionFiles } from './use-native-chat-mention-files'
import type { NativeChatComposerRoom } from '../native-chat-composer-types'
import type { NativeChatRoomContext } from '../../native-chat-room-context'
import {
  hostSessionMentions,
  NO_HOST_SESSION_MENTIONS,
  rankHostSessionMentions,
  type HostSessionLists,
  type HostSessionSelf
} from './native-chat-host-session-mentions'

// The `@` list shows at most this many of each kind for a query, as it caps files.
const ROWS_PER_KIND = 8
const NO_VALUES: readonly string[] = []

/** The host's other chats and terminals for `@` (`query` non-null while open), read once each
 *  time it opens; without `self`, none. */
export function useNativeChatHostSessions(
  query: string | null,
  self: HostSessionSelf | undefined,
  { terminalTabId, structuredWorktreeId }: { terminalTabId: string; structuredWorktreeId?: string }
) {
  const paneKey = self?.paneKey
  const sessionId = self?.sessionId
  const ptyId = self?.ptyId ?? null
  const open = query !== null && paneKey !== undefined
  // 'pending' while the lists are on their way, so Enter waits for them as it waits for files.
  const [lists, setLists] = useState<
    (HostSessionLists & { worktreeId: string | undefined }) | 'pending' | null
  >(null)
  useEffect(() => {
    setLists(null)
    if (!open) {
      return
    }
    const host = hostSessionTarget({ terminalTabId, structuredWorktreeId })
    if (!host) {
      return
    }
    const { target, worktreeId } = host
    setLists('pending')
    const hostId = getRuntimeTargetHostId(target)
    let live = true
    void readHostSessionLists(target, true).then(({ agents, terminals }) => {
      if (!live) {
        return
      }
      // With bots off a bot's home is a plain folder.
      const bots = readBotsEnabled() ? readBots() : []
      setLists({
        worktreeId,
        hostKey: hostSessionTargetKey(target),
        agents: agents ?? [],
        terminals: terminals ?? [],
        isBotHome: (worktreeId) => findBotByWorkspace(bots, worktreeId, hostId) !== null
      })
    })
    return () => {
      live = false
    }
  }, [open, structuredWorktreeId, terminalTabId])
  const mentions = useMemo(() => {
    return lists && lists !== 'pending' && paneKey !== undefined
      ? hostSessionMentions(lists, { paneKey, sessionId, ptyId, worktreeId: lists.worktreeId })
      : NO_HOST_SESSION_MENTIONS
  }, [lists, paneKey, sessionId, ptyId])
  return useMemo(
    () => ({
      loading: lists === 'pending',
      chats: mentions.chats,
      terminals: mentions.terminals,
      references: mentions.references,
      values:
        query === null
          ? NO_VALUES
          : [
              ...rankHostSessionMentions(mentions.search.chats, query, ROWS_PER_KIND),
              ...rankHostSessionMentions(mentions.search.terminals, query, ROWS_PER_KIND)
            ]
    }),
    [lists, mentions, query]
  )
}

/** A chat composer's `@` scope: its terminal tab, its structured chat, and its own pane and terminal. */
export function nativeChatMentionScope(
  terminalTabId: string,
  chat: { worktreeId?: string; sessionId?: string } | undefined,
  paneKey: string,
  ptyId: string | null
): { terminalTabId: string; structuredWorktreeId: string | undefined; self: HostSessionSelf } {
  return {
    terminalTabId,
    structuredWorktreeId: chat?.worktreeId,
    self: { paneKey, sessionId: chat?.sessionId, ptyId }
  }
}

type HostSessionRows = ReturnType<typeof useNativeChatHostSessions>
const NO_MATCHES: NativeChatMentionFiles = { files: [], loading: false, failed: false }

/** The `@` values: the room's bots, then files, then the host's chats and terminals. Enter waits
 *  for the host's lists as it waits for files. */
export function withHostSessionRows(
  room: NativeChatComposerRoom | undefined,
  query: string | null,
  fileQuery: string | null,
  pickable: readonly string[],
  workspaceFiles: NativeChatMentionFiles,
  host: HostSessionRows
): NativeChatMentionFiles {
  const listing = host.loading ? { ...workspaceFiles, loading: true } : workspaceFiles
  if (!room) {
    return host.values.length > 0
      ? { ...listing, files: [...listing.files, ...host.values] }
      : listing
  }
  if (!room.withFiles) {
    return query === null
      ? NO_MATCHES
      : { files: [...pickable, ...host.values], loading: false, failed: false }
  }
  return fileQuery === null
    ? { files: [...pickable, ...host.values], loading: host.loading, failed: false }
    : { ...listing, files: [...pickable, ...listing.files, ...host.values] }
}

/** Without a room, the host's chats and terminals alone make the `@` list's groups. */
export function hostOnlyRoomContext(
  host: HostSessionRows
): ContextType<typeof NativeChatRoomContext> {
  return host.values.length > 0
    ? { replies: null, mentions: [], withFiles: true, unavailable: NO_VALUES, host }
    : null
}
