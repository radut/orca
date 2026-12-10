import type { ChatHeartbeat } from '../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'
import { versionedJsonRecordFile } from '../versioned-json-record-file'

function isChatHeartbeat(value: unknown): value is ChatHeartbeat {
  return (
    !!value &&
    typeof value === 'object' &&
    'orcaSessionId' in value &&
    typeof value.orcaSessionId === 'string' &&
    'everyMs' in value &&
    typeof value.everyMs === 'number' &&
    'message' in value &&
    typeof value.message === 'string' &&
    'maxBeats' in value &&
    (value.maxBeats === null || typeof value.maxBeats === 'number') &&
    'beats' in value &&
    typeof value.beats === 'number' &&
    'lastBeatAt' in value &&
    (value.lastBeatAt === null || typeof value.lastBeatAt === 'number') &&
    'startedAt' in value &&
    typeof value.startedAt === 'number' &&
    (!('chatSessionId' in value) || typeof value.chatSessionId === 'string')
  )
}

const STORE = versionedJsonRecordFile('chat-heartbeats.json', 1, isChatHeartbeat)

/** Each chat's heartbeat, kept across Orca restarts so it keeps nudging after one. */
export const loadChatHeartbeats = STORE.load

export const saveChatHeartbeats = STORE.save
