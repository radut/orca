import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import { CliChatResumeMenuItems } from './CliChatResumeMenuItems'
import { NativeChatCliForkMenuItems } from './NativeChatCliForkMenuItems'
import type { NativeChatTabSession } from './tab-session-history-switch'

export function TabSessionSurfaceSwitchMenuItems({
  chatShortcut,
  ...props
}: {
  tab: Pick<TerminalTab, 'id' | 'worktreeId'>
  nativeChat?: NativeChatTabSession
  leadingSeparator: boolean
  /** The toggle shortcut's label, when it resumes this tab in a new chat. */
  chatShortcut?: string | null
  onComplete?: () => void
}): React.JSX.Element | null {
  return props.nativeChat ? (
    <NativeChatCliForkMenuItems {...props} nativeChat={props.nativeChat} />
  ) : (
    <CliChatResumeMenuItems {...props} chatShortcut={chatShortcut} />
  )
}
