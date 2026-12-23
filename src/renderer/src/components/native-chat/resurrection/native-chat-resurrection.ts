import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { AgentSessionResurrection } from '../../../../../shared/agent-session/lifecycle/agent-session-resurrection'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { useAppViewExternalStore } from '@/store/retained-views/app-state-view'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  useStructuredChatTabNamingFailure,
  useStructuredChatTabOwner
} from '@/runtime/native-chat/naming/structured-conversation-name'
import { useSessionFeed } from '../session/status/structured-agent-session-status-hooks'

export type NativeChatResurrectionTarget = { sessionId: string; target: RuntimeClientTarget }

export type NativeChatResurrectionView = NativeChatResurrectionTarget & {
  agentName: string
  resurrection: AgentSessionResurrection | undefined
  /** The error row that says why the agent is down: the newest one since the last message. */
  downRowId: string | null
}

export const NativeChatResurrectionContext = createContext<NativeChatResurrectionView | null>(null)

export function useNativeChatResurrectionView(): NativeChatResurrectionView | null {
  return useContext(NativeChatResurrectionContext)
}

/** The host's word on this chat's agent being down; absent while it runs or on older hosts. */
export function useStructuredAgentSessionResurrection(
  sessionId: string,
  target: RuntimeClientTarget
): AgentSessionResurrection | undefined {
  const { feed, subscribe } = useSessionFeed(sessionId, target)
  return useAppViewExternalStore(
    subscribe,
    () => feed.getSnapshot().get(sessionId)?.resurrection,
    () => undefined
  )
}

export type NativeChatResurrectResult = 'ok' | 'failed' | null

/** One try now on the chat's host, and what it answered. */
export function useNativeChatResurrectNow({ sessionId, target }: NativeChatResurrectionTarget): {
  pending: boolean
  result: NativeChatResurrectResult
  resurrectNow: () => void
} {
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<NativeChatResurrectResult>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const resurrectNow = useCallback(() => {
    setPending(true)
    setResult(null)
    void callStructuredAgentSession<{ ok?: boolean }>(target, 'agentSession.resurrect', {
      sessionId
    })
      .then(
        (answer): NativeChatResurrectResult => (answer?.ok ? 'ok' : 'failed'),
        (): NativeChatResurrectResult => 'failed'
      )
      .then((answered) => {
        if (mounted.current) {
          setResult(answered)
          setPending(false)
        }
      })
  }, [sessionId, target])
  return { pending, result, resurrectNow }
}

const noSubscription = (): (() => void) => () => {}

export type NativeChatTabResurrection = NativeChatResurrectionTarget & {
  resurrection: AgentSessionResurrection
}

/** A chat tab's down agent, read from its owning host's feed; null for other tabs. */
export function useStructuredChatTabResurrection(
  tab: Pick<Tab, 'entityId' | 'worktreeId' | 'executionHostId'> | undefined
): NativeChatTabResurrection | null {
  const owner = useStructuredChatTabOwner(tab)
  const target = useMemo(() => structuredAgentSessionTargetForHost(owner), [owner])
  const feed = useMemo(
    () => (target ? getStructuredAgentSessionStatusFeed(target) : null),
    [target]
  )
  const sessionId = tab?.entityId
  const subscribe = useCallback(
    (listener: () => void) =>
      feed && sessionId ? feed.subscribeSession(sessionId, listener) : noSubscription(),
    [feed, sessionId]
  )
  const resurrection = useAppViewExternalStore(
    subscribe,
    () => (feed && sessionId ? feed.getSnapshot().get(sessionId)?.resurrection : undefined),
    () => undefined
  )
  return useMemo(
    () => (resurrection && target && sessionId ? { sessionId, target, resurrection } : null),
    [resurrection, target, sessionId]
  )
}

/** What a chat tab's hover card warns of: its name failing, and its agent being down. */
export function useStructuredChatTabAlerts(
  tab: Pick<Tab, 'entityId' | 'worktreeId' | 'executionHostId'> | undefined
): {
  namingFailure: ReturnType<typeof useStructuredChatTabNamingFailure>
  resurrection: NativeChatTabResurrection | null
} {
  return {
    namingFailure: useStructuredChatTabNamingFailure(tab),
    resurrection: useStructuredChatTabResurrection(tab)
  }
}
