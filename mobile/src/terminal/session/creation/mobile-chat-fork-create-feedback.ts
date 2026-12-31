import { translate } from '../../../i18n/mobile-i18n'
import { isRpcDeliveryUnknown } from '../../../transport/rpc/rpc-delivery-ambiguity'
import { isLogicalClientCutoverError } from '../../../transport/connection/logical-client-cutover-error'
import { RpcIncompatibleReplyError } from '../../../transport/rpc/rpc-incompatible-reply-error'
import { PROJECT_RUNTIME_REPAIR_REQUIRED_CODE } from '../../../../../src/shared/execution-host/project-runtime-repair-message'
import {
  SESSION_TABS_CHAT_FORK_CLI_MUSE_RUNTIME_CAPABILITY,
  SESSION_TABS_CHAT_FORK_CLI_RUNTIME_CAPABILITY
} from '../../../../../src/shared/remote-runtime/protocol/session-tabs-runtime-capabilities'
import type { RpcResponse } from '../../../transport/rpc/rpc-wire-types'
import {
  chatForkSourceReason,
  type ChatForkSourceReason
} from '../../../../../src/shared/ai-vault/fork-transfer/chat-fork-source-reason'
import { createdTerminalDesktopWarning } from '../mobile-session-terminal-reply-schema'

export function hostSupportsMobileChatFork(
  hostCapabilities: readonly string[] | undefined,
  agent: string
): boolean {
  if (hostCapabilities?.includes(SESSION_TABS_CHAT_FORK_CLI_RUNTIME_CAPABILITY) !== true) {
    return false
  }
  return (
    agent !== 'muse' ||
    hostCapabilities.includes(SESSION_TABS_CHAT_FORK_CLI_MUSE_RUNTIME_CAPABILITY)
  )
}

export function mobileChatForkCreateReplyMessage(
  agentName: string,
  response: RpcResponse
): string | null {
  if (!response.ok) {
    return mobileChatForkRefusalMessage(agentName, response.error.code, response.error.data)
  }
  return createdTerminalDesktopWarning(response.result)
    ? translate(
        'session.chatForkFeedback.desktopTabHidden',
        '{{agentName}} opened in a CLI, but its desktop tab could not be shown. Check open tabs on the host before retrying.',
        { agentName }
      )
    : null
}

export function mobileChatForkRefusalMessage(
  agentName: string,
  code: string,
  data?: unknown
): string {
  const reason = code === 'chat_fork_source_unavailable' ? chatForkSourceReason(data) : null
  const guidance = reason
    ? chatForkSourceGuidance(reason)
    : code === 'chat_fork_anchor_changed'
      ? translate('session.chatForkFeedback.anchorChanged', 'Select a tab and try again.')
      : code === 'chat_fork_runtime_incompatible'
        ? translate(
            'session.chatForkFeedback.runtimeIncompatible',
            'Open the chat in a native workspace on its host and try again.'
          )
        : code === 'chat_fork_source_unavailable'
          ? translate(
              'session.chatForkFeedback.sourceUnavailable',
              "Check that the chat has a saved conversation and review the agent's command and settings on the host, then try again."
            )
          : code === PROJECT_RUNTIME_REPAIR_REQUIRED_CODE
            ? translate(
                'session.chatForkFeedback.runtimeRepairRequired',
                'Review Project Runtime settings on the host and restore native Windows execution for this chat, then try again.'
              )
            : translate(
                'session.chatForkFeedback.reconnectCheckTabs',
                'Reconnect and check open tabs on the host before retrying.'
              )
  return translate(
    'session.chatForkFeedback.openFailedWithGuidance',
    'Could not open {{agentName}} in a new CLI. {{guidance}}',
    { agentName, guidance }
  )
}

/** The host's reason for refusing the fork's source, in the phone's language. */
export function chatForkSourceGuidance(reason: ChatForkSourceReason): string {
  switch (reason) {
    case 'transcript-missing':
      return translate(
        'session.chatForkFeedback.reason.transcriptMissing',
        "The host can't find this chat's saved conversation. Open the chat on the host and try again."
      )
    case 'message-missing':
      return translate(
        'session.chatForkFeedback.reason.messageMissing',
        'The saved chat no longer has this message. Open the chat again and fork from a newer reply.'
      )
    case 'cut-unsupported':
      return translate(
        'session.chatForkFeedback.reason.cutUnsupported',
        "This chat can't be forked at that message. Open the chat again and try again."
      )
    case 'copy-failed':
      return translate(
        'session.chatForkFeedback.reason.copyFailed',
        'The host could not copy the saved chat. Try again.'
      )
    case 'no-conversation':
      return translate(
        'session.chatForkFeedback.reason.noConversation',
        'This chat has no saved conversation yet. Send a message, then try again.'
      )
    case 'save-unconfirmed':
      return translate(
        'session.chatForkFeedback.reason.saveUnconfirmed',
        "The host couldn't confirm this conversation was saved. Try again after the agent responds."
      )
    case 'not-on-host':
      return translate(
        'session.chatForkFeedback.reason.notOnHost',
        "This chat's saved conversation isn't on this host. Fork it from the host that runs it."
      )
    case 'after-rewind':
      return translate(
        'session.chatForkFeedback.reason.afterRewind',
        'Send a message after rewinding this chat, then try again.'
      )
    case 'chat-moved':
      return translate(
        'session.chatForkFeedback.reason.chatMoved',
        'The chat moved or closed while the fork was being prepared. Open it again and try again.'
      )
    case 'not-own-chat':
      return translate(
        'session.chatForkFeedback.reason.notOwnChat',
        'Only chats in your own tabs can be forked here.'
      )
    case 'agent-unsupported':
      return translate(
        'session.chatForkFeedback.reason.agentUnsupported',
        "This chat's agent can't open in a CLI."
      )
    case 'cli-start-unavailable':
      return translate(
        'session.chatForkFeedback.reason.cliStartUnavailable',
        "The host couldn't build the CLI command for this chat. Review the agent's command and settings on the host, then try again."
      )
    case 'import-missing':
      return translate(
        'session.chatForkFeedback.reason.importMissing',
        'The copied chat is no longer on the host. Fork it again.'
      )
  }
}

export function mobileChatForkRequestFailureMessage(agentName: string, error: unknown): string {
  return isRpcDeliveryUnknown(error) ||
    isLogicalClientCutoverError(error) ||
    error instanceof RpcIncompatibleReplyError
    ? translate(
        'session.chatForkFeedback.mayHaveOpened',
        '{{agentName}} may have opened. Reconnect and check open tabs on the host before retrying.',
        { agentName }
      )
    : translate(
        'session.chatForkFeedback.openFailed',
        'Could not open {{agentName}} in a new CLI. Check the chat and host settings, then try again.',
        { agentName }
      )
}
