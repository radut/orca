import type {
  PaneAgentRestartReply,
  PaneAgentRestartRequest
} from '../../../shared/native-chat/agent-presence/pane-agent-restart-contract'

export type PaneAgentRestartUiApi = {
  /** A paired client asks this window to restart a pane's agent in place. */
  onRequestPaneAgentRestart: (
    callback: (data: PaneAgentRestartRequest & { requestId: string }) => void
  ) => () => void
  replyPaneAgentRestart: (reply: PaneAgentRestartReply) => void
}
