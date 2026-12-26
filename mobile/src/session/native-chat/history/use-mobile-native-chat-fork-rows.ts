import { useMemo } from 'react'
import { latestAgentSessionContextClearSequence } from '../../../../../src/shared/agent-session/conversation-context/agent-session-context-clear'
import {
  projectionBesideStreamedText,
  rowsBesideStreamedText
} from '../../../../../src/shared/agent-session/view/structured-agent-session-streamed-text-rows'
import { nativeChatForkInventory } from '../../../../../src/shared/native-chat/transcript/turns/native-chat-fork-offer'
import type { NativeChatMessage } from '../../../../../src/shared/native-chat/native-chat-types'
import {
  nativeChatTurnMembership,
  type NativeChatTurnJournal
} from '../../../../../src/shared/native-chat/transcript/turns/native-chat-turn-membership'

/** The chat rows' turn keys and fork inventory, read beside streamed text so a token changes none. */
export function useMobileNativeChatForkRows(
  messages: readonly NativeChatMessage[],
  turnJournal: NativeChatTurnJournal | null,
  needsTurnKeys: boolean
) {
  // A streamed text change leaves turn identity, forkable rows and the /clear boundary intact.
  const structure = projectionBesideStreamedText(messages)
  const items = turnJournal && rowsBesideStreamedText(turnJournal.items)
  const { submissions, latestTurn, working } = turnJournal ?? {}
  const turns = useMemo(() => {
    if (!needsTurnKeys || !items?.length || !submissions) {
      return null
    }
    const membership = nativeChatTurnMembership(structure, {
      items,
      submissions,
      latestTurn,
      working
    })
    const keyById = new Map<string, string | undefined>()
    structure.forEach((message, index) => {
      keyById.set(message.id, membership.turnKeys[index])
    })
    return {
      keyById,
      liveTurnKey: membership.liveTurnKey,
      latestTurnKey: membership.turnKeys.findLast((key) => key !== undefined)
    }
  }, [items, submissions, latestTurn, working, structure, needsTurnKeys])
  const { forkableItemIds, inheritedThroughSequence, contextFloorSequence } = useMemo(
    () => ({
      ...nativeChatForkInventory(items ?? []),
      contextFloorSequence: latestAgentSessionContextClearSequence(items ?? [])
    }),
    [items]
  )
  return { turns, forkableItemIds, inheritedThroughSequence, contextFloorSequence }
}
