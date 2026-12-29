import type {
  AgentListResult,
  AgentReadResult,
  AgentSendResult,
  AgentShowResult,
  AgentStopResult,
  AgentWaitResult
} from '../../agent-conversations/agent-conversation-contracts'
import type { AgentLaunchResult } from '../../agent-launch/contracts/agent-launch-intent'

export type AgentRpcResults = {
  'agent.launch': AgentLaunchResult
  'agent.launchReplay': AgentLaunchResult
  'agent.list': AgentListResult
  'agent.read': AgentReadResult
  'agent.send': AgentSendResult
  'agent.show': AgentShowResult
  'agent.stop': AgentStopResult
  'agent.wait': AgentWaitResult
}
