import * as z from 'zod'
import { addContextParamsSchema, addContextResultSchema } from './bridge-add-context-verbs'
import { chatForkParamsSchema, chatForkResultSchema } from './bridge-chat-fork-verb'
import { readAloudParamsSchema, readAloudResultSchema } from './bridge-read-aloud-verb'

// Read aloud, the Fork sheet and the Add context sheet share one verb, so the session route stays
// within the manifest's 16 optional grants; every shell that has one of them has all three.
export const BRIDGE_CHAT_ACT_VERB = 'native.chat.act'

const chatActParamsSchema = z.discriminatedUnion('action', [
  ...readAloudParamsSchema.options,
  z.strictObject({ action: z.literal('fork'), ...chatForkParamsSchema.shape }),
  z.strictObject({ action: z.literal('addContext'), ...addContextParamsSchema.shape })
])

const chatActResultSchema = z.union([
  readAloudResultSchema,
  chatForkResultSchema,
  addContextResultSchema
])

export type BridgeChatActPart = 'readAloud' | 'fork' | 'addContext'

/** Which server answers a call, with the params that server reads (fork and Add context take no action). */
export function readBridgeChatAct(params: unknown): { part: BridgeChatActPart; params: unknown } {
  if (typeof params === 'object' && params !== null && 'action' in params) {
    const { action, ...rest } = params
    if (action === 'fork' || action === 'addContext') {
      return { part: action, params: rest }
    }
  }
  return { part: 'readAloud', params }
}

// The verb's row in the shell's verb table.
export const BRIDGE_CHAT_ACT_NATIVE_VERB = {
  [BRIDGE_CHAT_ACT_VERB]: { params: chatActParamsSchema, result: chatActResultSchema }
} as const
