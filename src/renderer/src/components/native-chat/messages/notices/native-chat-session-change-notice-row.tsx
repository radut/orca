import type { nativeChatNoticeLook } from '../../../../../../shared/native-chat/transcript/notices/native-chat-notice'
import { NativeChatForkedFromRow } from './NativeChatForkedFromRow'
import { NativeChatHarnessSwitchedRow } from './NativeChatHarnessSwitchedRow'
import { NativeChatContextHandoffRow } from './NativeChatContextHandoffRow'
import { NativeChatAutomaticSwitchRow } from '../reasoning/NativeChatSwitchingAccountsLine'

/** The rows that mark where a chat's session came from or moved to; null for any other notice. */
export function nativeChatSessionChangeNoticeRow(
  look: ReturnType<typeof nativeChatNoticeLook>,
  executionHostId?: string
): React.JSX.Element | null {
  if (look.kind === 'forked-from') {
    return <NativeChatForkedFromRow look={look} />
  }
  if (look.kind === 'harness-switched') {
    return <NativeChatHarnessSwitchedRow look={look} executionHostId={executionHostId} />
  }
  if (look.kind === 'context-handoff') {
    return <NativeChatContextHandoffRow look={look} />
  }
  if (look.kind === 'automatic-switch') {
    return <NativeChatAutomaticSwitchRow look={look} />
  }
  return null
}
