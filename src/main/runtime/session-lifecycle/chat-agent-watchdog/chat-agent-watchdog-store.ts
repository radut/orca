import { versionedJsonRecordFile } from '../versioned-json-record-file'
import type { ChatAgentWatchdogRecord } from './chat-agent-watchdog-types'

const STORE_FILE = 'chat-agent-watchdog.json'
const STORE_VERSION = 1

const PHASES: ReadonlySet<unknown> = new Set(['running', 'exited', 'restarting', 'gave-up'])

function isRecord(value: unknown): value is ChatAgentWatchdogRecord {
  if (!value || typeof value !== 'object' || !('state' in value) || !('seenPtyId' in value)) {
    return false
  }
  const { state, seenPtyId } = value
  return (
    !!state &&
    typeof state === 'object' &&
    'phase' in state &&
    'agent' in state &&
    'attempts' in state &&
    PHASES.has(state.phase) &&
    typeof state.agent === 'string' &&
    Array.isArray(state.attempts) &&
    (seenPtyId === null || typeof seenPtyId === 'string')
  )
}

const STORE = versionedJsonRecordFile(STORE_FILE, STORE_VERSION, isRecord)

/** Each chat pane's watchdog record, kept across Orca restarts so a pending resume or an exit is not lost. */
export const loadChatAgentWatchdogRecords = STORE.load

export const saveChatAgentWatchdogRecords = STORE.save
