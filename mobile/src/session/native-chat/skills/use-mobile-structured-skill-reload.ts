import { useCallback, useMemo } from 'react'
import {
  AGENT_SESSION_RELOAD_SKILLS_METHOD,
  type AgentSessionSkillReloadResult
} from '../../../../../src/shared/agent-session/options/protocol/agent-session-skill-reload'
import { AGENT_SESSION_RELOAD_SKILLS_RUNTIME_CAPABILITY } from '../../../../../src/shared/agent-session/capabilities/agent-session-runtime-capabilities'
import {
  agentSessionSkillReloadFailedNotice,
  agentSessionSkillReloadNotice
} from '../../../../../src/shared/agent-session/view/agent-session-skill-reload-notice'
import { translate } from '../../../i18n/mobile-i18n'
import { useRouteRelaysCapability } from '../../../worktree/execution-hosts/workspace-server-context'
import type { MobileStructuredAgentSessionArgs } from '../agent-session/mobile-structured-agent-session-contract'
import { callAgentSession } from '../agent-session/mobile-structured-agent-session-rpc'
import { useMobileRegisteredAgent } from '../agent-session/use-mobile-registered-agent'

// Claude answers each of its two re-reads within 10 s.
const RELOAD_TIMEOUT_MS = 30_000

/** `/reload`: resolves to the notice saying what the chat's agent re-read. */
export type MobileStructuredSkillReload = () => Promise<string>

/** Offered where the host answers a phone's reload and its agent re-reads skills in place. */
export function useMobileStructuredSkillReload(
  session: Pick<
    MobileStructuredAgentSessionArgs,
    'client' | 'sessionId' | 'agent' | 'hostSupport' | 'enabled'
  >
): MobileStructuredSkillReload | null {
  const { client, sessionId, agent } = session
  const relayed = useRouteRelaysCapability(AGENT_SESSION_RELOAD_SKILLS_RUNTIME_CAPABILITY)
  const hostReloads = session.enabled && relayed && session.hostSupport?.reloadSkills === true
  const registered = useMobileRegisteredAgent(client, hostReloads, agent)
  const offered = hostReloads && registered?.capabilities.reloadSkills === true && !!sessionId
  const reload = useCallback(async (): Promise<string> => {
    if (!client || !sessionId) {
      return agentSessionSkillReloadFailedNotice(translate)
    }
    return await callAgentSession<AgentSessionSkillReloadResult>(
      client,
      AGENT_SESSION_RELOAD_SKILLS_METHOD,
      { sessionId },
      RELOAD_TIMEOUT_MS
    ).then(
      (result) => agentSessionSkillReloadNotice(result, translate),
      () => agentSessionSkillReloadFailedNotice(translate)
    )
  }, [client, sessionId])
  return useMemo(() => (offered ? reload : null), [offered, reload])
}
