import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { requiredString } from '../../rpc-contract/rpc-param-primitives'

export const CHAT_HEARTBEAT_DEFAULT_MESSAGE = 'continue'
export const CHAT_HEARTBEAT_DEFAULT_EVERY_MS = 10 * 60_000
export const CHAT_HEARTBEAT_MIN_EVERY_MS = 60_000
export const CHAT_HEARTBEAT_MAX_EVERY_MS = 24 * 60 * 60_000
export const CHAT_HEARTBEAT_MAX_MESSAGE_LENGTH = 4000
export const CHAT_HEARTBEAT_MAX_BEATS = 1000

export type ChatHeartbeatStopReason = 'owner' | 'agent' | 'max-beats' | 'chat-gone' | 'input-held'

/** One chat's heartbeat as the host keeps it, keyed by the chat's Orca session ID. */
export type ChatHeartbeat = {
  orcaSessionId: string
  everyMs: number
  message: string
  /** Null: no cap. */
  maxBeats: number | null
  beats: number
  lastBeatAt: number | null
  startedAt: number
  /** A chat's running session, which names its tab once a /clear moves it off the root ID. */
  chatSessionId?: string
}

export type ChatHeartbeatList = { heartbeats: ChatHeartbeat[] }

/** Set result: the heartbeat now running, or null with why it stopped. */
export type ChatHeartbeatSetResult =
  | { heartbeat: ChatHeartbeat; stopped?: undefined }
  | { heartbeat: null; stopped: ChatHeartbeatStopReason | null }

export const ChatHeartbeatSetParams = lazyZodSchema(() =>
  z.object({
    /** An Orca session ID, or a terminal handle the host resolves to the agent in it. */
    chat: requiredString('Missing chat ID'),
    everyMs: z
      .number()
      .int()
      .min(CHAT_HEARTBEAT_MIN_EVERY_MS)
      .max(CHAT_HEARTBEAT_MAX_EVERY_MS)
      .optional(),
    message: z.string().trim().min(1).max(CHAT_HEARTBEAT_MAX_MESSAGE_LENGTH).optional(),
    maxBeats: z.number().int().min(1).max(CHAT_HEARTBEAT_MAX_BEATS).nullable().optional(),
    off: z.boolean().optional(),
    /** The agent itself turned it off: it reports its work done. */
    byAgent: z.boolean().optional()
  })
)

export const ChatHeartbeatListParams = lazyZodSchema(() =>
  z.object({
    /** Only this chat's heartbeat, named as `chatHeartbeat.set` names it. */
    chat: z.string().trim().min(1).optional()
  })
)

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 60 * 60_000 }

/** `10m`, `90s`, `1h`, or bare minutes; null when unreadable or outside the allowed range. */
export function parseChatHeartbeatInterval(text: string): number | null {
  const match = /^(\d+(?:\.\d+)?)\s*([smh]?)$/i.exec(text.trim())
  if (!match) {
    return null
  }
  const ms = Math.round(Number(match[1]) * UNIT_MS[(match[2] || 'm').toLowerCase()])
  return ms >= CHAT_HEARTBEAT_MIN_EVERY_MS && ms <= CHAT_HEARTBEAT_MAX_EVERY_MS ? ms : null
}

export function formatChatHeartbeatInterval(ms: number): string {
  if (ms % (60 * 60_000) === 0) {
    return `${ms / (60 * 60_000)}h`
  }
  return ms % 60_000 === 0 ? `${ms / 60_000}m` : `${Math.round(ms / 1000)}s`
}

export type ChatHeartbeatSetInput = {
  chat: string
  everyMs?: number
  message?: string
  maxBeats?: number | null
  off?: boolean
  byAgent?: boolean
}
