import { agentSessionForkSourceFailureWords } from '../../../../../../shared/agent-session/failures/agent-session-fork-source-failure-words'
import { sayAgentSessionFailureTranslated } from '../../../../lib/agent-session/failure-text/agent-session-failure-words-text'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { STRUCTURED_LAUNCH_FORK_UNSUPPORTED_REFUSAL } from '@/lib/agent-session/launch/structured-agent-session-launch-fork-support'
import { structuredLaunchFailure } from '@/lib/agent-session/launch/structured-agent-session-launch-failure'
import { hostPermissionRefusedText } from '@/lib/agent-session/launch/structured-agent-session-launch-permission-notice'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { StructuredAgentSessionCreateRefusalError } from '@/lib/agent-session/launch/structured-agent-session-launch-errors'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'

/** The fork's progress toast, if any, and how to start it again. */
export type NativeChatForkFailureShown = {
  id: string | number | undefined
  retry: (() => void) | undefined
}

/** Replaces the fork's progress toast, when it has one; only a fork known not to exist offers Retry. */
export function reportNativeChatForkFailure(
  agent: TuiAgent,
  error: unknown,
  unconfirmed: boolean,
  shown: NativeChatForkFailureShown
): void {
  const agentLabel = structuredAgentLabel(agent)
  if (unconfirmed) {
    toast.error(
      translate('components.native-chat.fork.unconfirmed', "{{agent}} couldn't confirm the fork", {
        agent: agentLabel
      }),
      {
        id: shown.id,
        description: nativeChatForkUnconfirmedDetail()
      }
    )
    return
  }
  toast.error(
    translate('components.native-chat.fork.failed', "{{agent}} couldn't fork this chat", {
      agent: agentLabel
    }),
    {
      id: shown.id,
      description: forkFailureDetail(agentLabel, error),
      ...(shown.retry
        ? {
            action: {
              label: translate('components.native-chat.fork.retry', 'Retry'),
              onClick: shown.retry
            }
          }
        : {})
    }
  )
}

export function nativeChatForkUnconfirmedDetail(): string {
  return translate(
    'components.native-chat.fork.unconfirmedDetail',
    'It may have opened anyway. Check Session History before forking again.'
  )
}

export function forkFailureDetail(agentLabel: string, error: unknown): string {
  const code = error instanceof StructuredAgentSessionCreateRefusalError ? error.code : undefined
  if (code === STRUCTURED_LAUNCH_FORK_UNSUPPORTED_REFUSAL) {
    return translate(
      'components.native-chat.fork.hostUnsupported',
      'This host runs an older Orca. Update Orca on the host, then try again.'
    )
  }
  if (code === 'structured_agent_session_host_permission') {
    return hostPermissionRefusedText(agentLabel, 'refused')
  }
  const sourceFailure =
    error instanceof StructuredAgentSessionCreateRefusalError
      ? agentSessionForkSourceFailureWords(
          error.message,
          agentLabel,
          sayAgentSessionFailureTranslated
        )
      : null
  if (sourceFailure) {
    return sourceFailure
  }
  const causeText = structuredLaunchFailure(error)?.causeText
  if (causeText) {
    return causeText
  }
  // The host words its own fork refusals ("hasn't finished this response yet").
  if (code !== undefined && error instanceof Error && error.message && error.message !== code) {
    return error.message
  }
  return translate('components.native-chat.fork.failedDetail', 'Your chat is unchanged. Try again.')
}
