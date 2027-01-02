import type { AgentJournalRenderItem } from '../../../../../src/shared/agent-session/journal/agent-session-journal-types'
import { useMobileUnresolvedFailureRows } from './use-mobile-unresolved-failure-rows'
import { useMobileNativeChatResurrection } from './use-mobile-native-chat-resurrection'

/** The failure rows still unresolved, and the chat's down-agent retry state for its newest one. */
export function useMobileNativeChatDownRows(
  args: Parameters<typeof useMobileNativeChatResurrection>[0],
  items: readonly AgentJournalRenderItem[]
) {
  return {
    unresolvedFailureRows: useMobileUnresolvedFailureRows(items),
    resurrection: useMobileNativeChatResurrection(args, items)
  }
}
