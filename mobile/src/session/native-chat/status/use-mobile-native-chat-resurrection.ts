import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  agentSessionDownRowId,
  type AgentSessionResurrection
} from '../../../../../src/shared/agent-session/lifecycle/agent-session-resurrection'
import type { AgentJournalRenderItem } from '../../../../../src/shared/agent-session/journal/agent-session-journal-types'
import type { MobileStructuredAgentSessionArgs } from '../agent-session/mobile-structured-agent-session-contract'
import { mobileStructuredSessionStatusFeed } from '../agent-session/mobile-structured-session-status-feed'
import { callAgentSession } from '../agent-session/mobile-structured-agent-session-rpc'

/** A chat whose agent is down, its error row, and one try now on its host. */
export type MobileNativeChatResurrection = {
  /** The error row that shows the block; null when no row says why. */
  rowId: string | null
  resurrection: AgentSessionResurrection | undefined
  pending: boolean
  result: 'ok' | 'failed' | null
  resurrectNow: () => void
}

const noSubscription = (): (() => void) => () => {}

export function useMobileNativeChatResurrection(
  chat: Pick<
    MobileStructuredAgentSessionArgs,
    'client' | 'sessionId' | 'enabled' | 'connected' | 'hostSupport'
  >,
  items: readonly AgentJournalRenderItem[]
): MobileNativeChatResurrection | null {
  const { client, sessionId } = chat
  const live = chat.enabled && chat.connected && chat.hostSupport?.statusFeed === true
  const feed = live && client && sessionId ? mobileStructuredSessionStatusFeed(client) : null
  const subscribe = useCallback(
    (listener: () => void) => (feed ? feed.subscribe(listener) : noSubscription()),
    [feed]
  )
  const read = useCallback(
    () => (feed && sessionId ? feed.getSnapshot().get(sessionId)?.resurrection : undefined),
    [feed, sessionId]
  )
  const resurrection = useSyncExternalStore(subscribe, read, read)
  const rowId = useMemo(() => agentSessionDownRowId(items), [items])
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<'ok' | 'failed' | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const resurrectNow = useCallback(() => {
    if (!client || !sessionId) {
      return
    }
    setPending(true)
    setResult(null)
    void callAgentSession<{ ok?: boolean }>(client, 'agentSession.resurrect', { sessionId })
      .then(
        (answer): 'ok' | 'failed' => (answer?.ok ? 'ok' : 'failed'),
        (): 'ok' | 'failed' => 'failed'
      )
      .then((answered) => {
        if (mounted.current) {
          setResult(answered)
          setPending(false)
        }
      })
  }, [client, sessionId])
  return useMemo(
    () =>
      resurrection || result !== null
        ? { rowId, resurrection, pending, result, resurrectNow }
        : null,
    [rowId, resurrection, pending, result, resurrectNow]
  )
}
