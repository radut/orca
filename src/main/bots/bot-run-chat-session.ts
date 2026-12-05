// A bot automation run's own chat as a run session: what its agent does now, whether someone has it
// on screen, and closing it through the bot's own run chat close, which waits for owed mail, open
// items and queued sends.
import type { Automation } from '../../shared/automations/automation-definition'
import {
  isFinalAutomationRunStatus,
  type AutomationRun
} from '../../shared/automations/history/automation-run'
import {
  automationRunChats,
  isChatRun,
  runChatViewedNow,
  type RunChat,
  type RunChatSessions
} from '../automations/terminal-retention/automation-run-chats'
import type {
  AutomationRunSessionClosedReason,
  ObservedRunSession
} from '../../shared/automations/history/automation-run-session'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { botConversationCleanupRun } from '../runtime/orchestration/db/bot-requests/bot-conversation-acts-for-store'
import {
  lineageLiveSession,
  readAgentSessionRecordStore
} from '../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { structuredSessionMailReach } from '../runtime/orchestration/mailbox/routing/structured-session-mail-address'
import { botTurns } from './bot-automation-sessions'
import { botOfSession } from './bot-session-tabs'

type RunChatRuntime = Pick<OrcaRuntimeService, 'bots' | 'botRunChatCloser' | 'getOrchestrationDb'>

// Closes asked for and not seen done yet, by run chat: the closer reads them as due now.
const closing = new Map<string, AutomationRunSessionClosedReason>()

/** A run asked to close this chat: the closer closes it at its next pass, whatever its idle time. */
export function runChatDueNow(sessionId: string): boolean {
  return closing.has(sessionId)
}

/** Why a closed run chat closed, once; 'idle' when the bot's own countdown closed it. */
function takeRunChatCloseReason(sessionId: string): AutomationRunSessionClosedReason {
  const reason = closing.get(sessionId) ?? 'idle'
  closing.delete(sessionId)
  return reason
}

/** A chat the run started for itself; Home Chats, chosen chats and thread chats are never its own. */
function ownsBotRunChat(runtime: RunChatRuntime, run: AutomationRun): run is RunChat {
  return (
    isChatRun(run) &&
    run.session?.phase !== 'closed' &&
    botConversationCleanupRun(runtime.getOrchestrationDb(), run.chatSessionId) === run.id
  )
}

function liveSession(sessionId: string): string {
  const records = readAgentSessionRecordStore()
  return (records && lineageLiveSession(records, sessionId)?.sessionId) ?? sessionId
}

/** False once the chat is closed: it takes no mail and its tab is gone. */
function botRunChatOpen(runtime: RunChatRuntime, run: RunChat): boolean {
  const records = readAgentSessionRecordStore()
  const record = records?.getRecord(run.chatSessionId)
  return Boolean(
    records &&
    record &&
    structuredSessionMailReach(records, record, runtime.getOrchestrationDb()).kind !== 'ended'
  )
}

/** Working, waiting on a prompt for you, or idle. A person's message keeps the bot's rules: the
 *  chat stays a run chat. */
function observeBotRunChat(run: RunChat): ObservedRunSession {
  const work = getStructuredAgentSessionHost()?.publishedWork(liveSession(run.chatSessionId))
  const phase = work?.working
    ? 'working'
    : work?.actionablePrompts.length
      ? 'waiting'
      : work || isFinalAutomationRunStatus(run.status)
        ? 'idle'
        : null
  return { phase, since: null, typedByUser: false }
}

/** Asks the bot's closer to close the chat now; a pending prompt or running turn is stopped first,
 *  as the chat's own Stop does. Resolves false: the close lands on the closer's pass. */
async function requestBotRunChatClose(
  runtime: RunChatRuntime,
  run: RunChat,
  reason: AutomationRunSessionClosedReason
): Promise<boolean> {
  const closer = runtime.botRunChatCloser
  const bot = botOfSession(runtime.bots, run.chatSessionId)
  if (!closer || !bot) {
    return false
  }
  closing.set(run.chatSessionId, reason)
  const live = liveSession(run.chatSessionId)
  if (botTurns.running(live)) {
    await botTurns.stop(live)
  }
  closer.arm(bot, run.chatSessionId)
  return false
}

/** Bot run chats on the run session timers, closed by the bot's own closer; other run chats go to
 *  `others`. */
export function withBotRunChats(runtime: RunChatRuntime, others: RunChatSessions): RunChatSessions {
  const isBots = (run: RunChat) => botOfSession(runtime.bots, run.chatSessionId) !== null
  return {
    owns: (run): run is RunChat => ownsBotRunChat(runtime, run) || others.owns(run),
    observe: (run) => (isBots(run) ? observeBotRunChat(run) : others.observe(run)),
    viewedNow: (run) => (isBots(run) ? runChatViewedNow(run) : others.viewedNow(run)),
    open: (run) => (isBots(run) ? botRunChatOpen(runtime, run) : others.open(run)),
    close: (run, reason) =>
      isBots(run) ? requestBotRunChatClose(runtime, run, reason) : others.close(run, reason),
    // Its chat closed: by a run's timer or the next run, else by the bot's own countdown.
    closedReason: (run) =>
      isBots(run) ? takeRunChatCloseReason(run.chatSessionId) : others.closedReason(run)
  }
}

/** Run chats a host's retention sweep keeps: bots' first, then plain automation chats. */
export function botAwareRunChats(
  runtime: RunChatRuntime & OrcaRuntimeService
): (findAutomation: (automationId: string) => Automation | undefined) => RunChatSessions {
  return (findAutomation) => withBotRunChats(runtime, automationRunChats(runtime, findAutomation))
}
