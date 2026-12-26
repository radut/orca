import { translate } from '@/i18n/i18n'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  AGENT_SESSION_RELOAD_SKILLS_METHOD,
  type AgentSessionSkillReloadResult
} from '../../../../../../shared/agent-session/options/protocol/agent-session-skill-reload'
import {
  agentSessionSkillReloadFailedNotice,
  agentSessionSkillReloadNotice
} from '../../../../../../shared/agent-session/view/agent-session-skill-reload-notice'

/** `/reload` where `target` answers it: has the agent re-read skills in place; resolves to the notice. */
export function nativeChatSkillReloadCommand(
  target: RuntimeClientTarget | null,
  sessionId: string,
  { refreshCommands }: { refreshCommands?: () => void }
): (() => Promise<string>) | undefined {
  if (!target) {
    return undefined
  }
  return () =>
    callStructuredAgentSession<AgentSessionSkillReloadResult>(
      target,
      AGENT_SESSION_RELOAD_SKILLS_METHOD,
      { sessionId }
    ).then(
      (result) => {
        refreshCommands?.()
        return agentSessionSkillReloadNotice(result, translate)
      },
      () => agentSessionSkillReloadFailedNotice(translate)
    )
}
