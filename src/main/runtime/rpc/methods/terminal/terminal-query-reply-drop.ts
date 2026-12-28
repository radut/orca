import type { OrcaRuntimeService } from '../../../orca-runtime'
import type { TerminalViewportClient } from './terminal-stream-types'

/** A reply the PTY must not get: one the agent's reply policy suppresses, a phone's without reply authority, or a desktop view's while the host pane or a phone answers (#9156). */
export function isDroppedTerminalQueryReply(
  runtime: {
    parts: {
      views: Pick<
        OrcaRuntimeService['parts']['views'],
        | 'getDriver'
        | 'isHostPaneTerminalQueryOwner'
        | 'isMobileTerminalQueryReplyAuthority'
        | 'shouldForwardTerminalQueryReply'
      >
    }
  },
  ptyId: string,
  clientId: string,
  { client, text }: { client?: TerminalViewportClient; text?: string }
): boolean {
  const lacksAuthority =
    client?.type === 'mobile'
      ? !runtime.parts.views.isMobileTerminalQueryReplyAuthority(ptyId, clientId)
      : runtime.parts.views.isHostPaneTerminalQueryOwner(ptyId) ||
        runtime.parts.views.getDriver(ptyId).kind === 'mobile'
  // Every remote reply obeys the per-agent policy the host's own panes apply.
  return lacksAuthority || !runtime.parts.views.shouldForwardTerminalQueryReply(ptyId, text ?? '')
}
