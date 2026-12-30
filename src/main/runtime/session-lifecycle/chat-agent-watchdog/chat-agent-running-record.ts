import {
  classifyChatAgentExit,
  nextChatAgentRestartDelay,
  recentChatAgentRestarts
} from '../../../../shared/native-chat/agent-presence/chat-agent-watchdog-policy'
import type { ChatAgentWatchdogPane, ChatAgentWatchdogRecord } from './chat-agent-watchdog-types'

/** The record of an agent just seen running, keeping what the pane no longer reports, or null when unchanged. */
export function chatAgentRunningRecord(
  pane: ChatAgentWatchdogPane,
  record: ChatAgentWatchdogRecord | undefined,
  now: number
): ChatAgentWatchdogRecord | null {
  // A path or recipe is carried forward only with its own session: never a predecessor's under a successor's ID.
  const inherited =
    !pane.sessionId || pane.sessionId === record?.state.sessionId ? record : undefined
  const transcriptPath = pane.transcriptPath ?? inherited?.state.transcriptPath
  const next: ChatAgentWatchdogRecord = {
    seenPtyId: pane.ptyId,
    launchConfig: pane.launchConfig ?? inherited?.launchConfig,
    state: {
      phase: 'running',
      agent: pane.agent,
      sessionId: pane.sessionId ?? record?.state.sessionId ?? null,
      ...(transcriptPath ? { transcriptPath } : {}),
      attempts: recentChatAgentRestarts(record?.state.attempts ?? [], now)
    }
  }
  const unchanged =
    record?.state.phase === 'running' &&
    record.seenPtyId === next.seenPtyId &&
    record.state.sessionId === next.state.sessionId &&
    record.state.transcriptPath === next.state.transcriptPath &&
    record.launchConfig === next.launchConfig
  return unchanged ? null : next
}

/** The record of an automatic attempt starting now: counted in the window, with nothing scheduled. */
export function chatAgentStartedRecord(
  record: ChatAgentWatchdogRecord,
  now: number
): ChatAgentWatchdogRecord {
  const attempts = [...recentChatAgentRestarts(record.state.attempts, now), now]
  return { ...record, state: { ...record.state, attempts, nextAttemptAt: undefined } }
}

/** The record of an automatic attempt scheduled now, with its delay; null once the window's budget is spent. */
export function chatAgentScheduledRecord(
  record: ChatAgentWatchdogRecord,
  now: number
): { record: ChatAgentWatchdogRecord; delay: number } | null {
  // Published pruned, so the notice's attempt number matches the delay.
  const attempts = recentChatAgentRestarts(record.state.attempts, now)
  const delay = nextChatAgentRestartDelay(attempts, now)
  if (delay === null) {
    return null
  }
  const state = {
    ...record.state,
    phase: 'restarting' as const,
    attempts,
    nextAttemptAt: now + delay
  }
  return { record: { ...record, state }, delay }
}

/** The record of an exit the shell finishes gave; null for a stopped (Ctrl+Z) agent, which holds its session
 *  until `fg`. */
export function chatAgentExitedRecord(
  record: ChatAgentWatchdogRecord,
  taken: number | null | 'suspended' | 'ended-stopped',
  at: number
): ChatAgentWatchdogRecord | null {
  if (taken === 'suspended') {
    return null
  }
  const exitCode = taken === 'ended-stopped' ? null : taken
  // A stopped job ends only by a signal someone sent it (`kill %1`): ended on purpose, never restarted.
  const cause = taken === 'ended-stopped' ? 'interrupted' : classifyChatAgentExit(exitCode)
  const exit = { at, exitCode, cause, oom: false }
  return { ...record, state: { ...record.state, phase: 'exited', exit } }
}

/** The exit with the kernel's out-of-memory verdict added once its log was read. */
export function chatAgentExitWithOom(
  record: ChatAgentWatchdogRecord,
  oom: boolean
): ChatAgentWatchdogRecord {
  const exit = record.state.exit
  return oom && exit ? { ...record, state: { ...record.state, exit: { ...exit, oom } } } : record
}
