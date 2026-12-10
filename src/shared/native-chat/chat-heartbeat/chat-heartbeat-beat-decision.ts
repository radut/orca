import type { AgentStatusState } from '../../agent-status/contracts/agent-status-types'
import type { ChatHeartbeat } from './chat-heartbeat-contract'

export type ChatHeartbeatAgentView = {
  state: AgentStatusState
  stateStartedAt: number
} | null

/** Beat only when the agent has sat idle a full interval since its turn ended, the heartbeat
 *  started, and the last beat. Mid-turn (`working`) and open questions or permission prompts
 *  (`waiting`, `blocked`) skip the beat, as does input the terminal holds for a person. */
export function isChatHeartbeatDue(args: {
  heartbeat: Pick<ChatHeartbeat, 'everyMs' | 'startedAt' | 'lastBeatAt'>
  agent: ChatHeartbeatAgentView
  inputHeld: boolean
  now: number
}): boolean {
  const { heartbeat, agent } = args
  if (!agent || agent.state !== 'done' || args.inputHeld) {
    return false
  }
  const since = Math.max(agent.stateStartedAt, heartbeat.startedAt, heartbeat.lastBeatAt ?? 0)
  return args.now - since >= heartbeat.everyMs
}
