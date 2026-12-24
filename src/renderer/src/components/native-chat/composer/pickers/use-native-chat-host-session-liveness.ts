import { useContext, useEffect, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { AgentShowResult } from '../../../../../../shared/agent-conversations/agent-conversation-contracts'
import { AGENT_CONVERSATION_REFUSAL_CODES } from '../../../../../../shared/agent-conversations/agent-conversation-contracts'
import type { AgentReferenceKind } from '../../../../../../shared/orchestration/mailbox/orchestration-host-session-notes'
import {
  hostSessionTarget,
  NativeChatHostSessionScopeContext,
  readHostSessionLists
} from './native-chat-host-session-lists'

/** What a chat or terminal chip names now: `unknown` until read, or where it can't be. */
export type HostSessionLiveness =
  | { state: 'unknown' }
  | { state: 'gone' }
  | { state: 'live'; name?: string; agentType?: string }

const UNKNOWN: HostSessionLiveness = { state: 'unknown' }
const SHOW_TIMEOUT_MS = 5_000

function isUnknownAgent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === AGENT_CONVERSATION_REFUSAL_CODES.unknown
  )
}

/** Looks a chip's chat or terminal up once it shows: deleted, renamed, or the same. Reading
 *  never sends to, starts or wakes it. */
export function useNativeChatHostSessionLiveness(
  kind: AgentReferenceKind | undefined,
  address: string
): HostSessionLiveness {
  const scope = useContext(NativeChatHostSessionScopeContext)
  const [liveness, setLiveness] = useState<HostSessionLiveness>(UNKNOWN)
  const terminalTabId = scope?.terminalTabId
  const structuredWorktreeId = scope?.structuredWorktreeId
  useEffect(() => {
    setLiveness(UNKNOWN)
    const host =
      kind && terminalTabId !== undefined
        ? hostSessionTarget({ terminalTabId, structuredWorktreeId })
        : null
    if (!host) {
      return
    }
    let live = true
    const settle = (next: HostSessionLiveness) => live && setLiveness(next)
    if (kind === 'chat') {
      // `agent.show` knows a closed chat too, which a list of open ones would call deleted.
      callRuntimeRpc<AgentShowResult>(
        host.target,
        'agent.show',
        { id: address },
        { timeoutMs: SHOW_TIMEOUT_MS }
      ).then(
        (shown) => {
          const place = shown.places[0]
          settle({
            state: 'live',
            name: place?.title ?? undefined,
            agentType: place?.agent ?? undefined
          })
        },
        (error: unknown) => settle(isUnknownAgent(error) ? { state: 'gone' } : UNKNOWN)
      )
    } else {
      void readHostSessionLists(host.target).then(({ terminals }) => {
        if (!terminals) {
          return
        }
        const found = terminals.find(
          (terminal) => terminal.handle === address && !terminal.orphaned
        )
        // A terminal's own title follows what runs in it; only a name the user gave it is a rename.
        settle(found ? { state: 'live', name: found.paneTitle } : { state: 'gone' })
      })
    }
    return () => {
      live = false
    }
  }, [kind, address, terminalTabId, structuredWorktreeId])
  return liveness
}
