// One of a bot's chats by its id, read from that chat's records alone.
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatRow } from '../../../../shared/bots/bot-chat-row'
import { botOfHomeWorkspace } from '../../../../shared/bots/bot-homes'
import {
  formatOrcaSessionAddress,
  isOrcaSessionId
} from '../../../../shared/agent-session/identity/orca-session-address'
import { createCanonicalOrcaSessionResolver } from '../../orchestration/addressing/session-lineage/canonical-orca-session-id'
import {
  clearedInto,
  readAgentSessionRecordStore
} from '../../orchestration/addressing/session-lineage/structured-session-lineage'
import { createStructuredSessionReachContext } from '../../orchestration/mailbox/routing/structured-session-mail-address'
import { refuseUndeliverableSessionRecipientWith } from './orchestration/messaging/session-recipient'
import type { OrcaRuntimeService } from '../../orca-runtime'
import { isBotBackgroundRun } from '../../../bots/bot-background-run-records'
import { botChatRecordRow } from './bots-chats'

/** One of a bot's chats, by the id `orca bot chats` prints (its /clear root), as `readBotChats` would
 *  list it, reading only that chat's records: its cost doesn't grow with the bot's history. */
export async function readBotChat(
  runtime: Pick<
    OrcaRuntimeService,
    'ensureStructuredAgentSessionHost' | 'getOrchestrationDb' | 'lookAround'
  >,
  bot: Pick<Bot, 'folderWorkspaceId' | 'chatSessionId'>,
  id: string
): Promise<BotChatRow | null> {
  await runtime.ensureStructuredAgentSessionHost().catch(() => undefined)
  const store = readAgentSessionRecordStore()
  // The list shows a /clear chain by its newest session, so follow it there from the first.
  let record = store?.getRecord(id) ?? null
  const seen = new Set<string>()
  for (let next = record && clearedInto(record); store && next && !seen.has(next);) {
    seen.add(next)
    record = store.getRecord(next) ?? null
    next = record && clearedInto(record)
  }
  if (!store || !record || !isOrcaSessionId(record.sessionId)) {
    return null
  }
  const root = createCanonicalOrcaSessionResolver(store)
  const rootOf = (chat: string | null) => (chat && isOrcaSessionId(chat) ? root(chat) : null)
  const row =
    botOfHomeWorkspace([bot], record.location.workspaceId) &&
    !isBotBackgroundRun(runtime.lookAround, record)
      ? botChatRecordRow(record, (chat) => rootOf(chat) ?? chat, rootOf(bot.chatSessionId))
      : null
  if (!row || row.id !== id) {
    return null
  }
  const recipient = {
    sessionId: record.sessionId,
    address: formatOrcaSessionAddress(record.sessionId)
  }
  const context = createStructuredSessionReachContext(store, runtime.getOrchestrationDb())
  const refusal = refuseUndeliverableSessionRecipientWith(context, recipient, store)
  return {
    ...row,
    self: false,
    closed: refusal !== null,
    ...(refusal ? { reason: refusal.unreachable ?? 'unverifiable' } : {})
  }
}
