import { defineMethod } from '../../core'
import {
  ChatHeartbeatListParams,
  ChatHeartbeatSetParams,
  type ChatHeartbeatList,
  type ChatHeartbeatSetResult
} from '../../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'

/** `orca chat heartbeat` and the chat menu's Heartbeat…: nudge an existing chat while it sits idle. */
export const CHAT_HEARTBEAT_METHODS = [
  defineMethod({
    name: 'chatHeartbeat.list',
    permission: 'workspace',
    share: 'not-shared',
    params: ChatHeartbeatListParams,
    handler: async (params, { runtime }): Promise<ChatHeartbeatList> => ({
      heartbeats: await runtime.listChatHeartbeats(params.chat)
    })
  }),
  defineMethod({
    name: 'chatHeartbeat.set',
    permission: 'workspace',
    share: 'not-shared',
    params: ChatHeartbeatSetParams,
    handler: async (params, { runtime }): Promise<ChatHeartbeatSetResult> =>
      runtime.setChatHeartbeat(params)
  })
]
