import { useContext } from 'react'
import { MessageSquarePlus } from 'lucide-react'
import { NativeChatActionButton } from '../../composer/controls/NativeChatActionButton'
import { NativeChatInSubagentSheet } from '../../subagents/native-chat-subagent-sheet-context'
import { useTranslate } from '@/i18n/use-translate'
import { useNativeChatHandOffAction } from './native-chat-hand-off-context'

/** A turn the model declined (the provider's typed refusal stop): the person may hand the chat to
 *  another agent. Nothing retries or switches on its own. */
export function NativeChatDeclinedHandOffButton(): React.JSX.Element | null {
  const handOff = useNativeChatHandOffAction()
  const inSubagentSheet = useContext(NativeChatInSubagentSheet)
  const t = useTranslate()
  if (!handOff || inSubagentSheet) {
    return null
  }
  return (
    <NativeChatActionButton
      icon={<MessageSquarePlus className="size-3.5" />}
      label={t(
        'components.native-chat.notices.handOffToAnotherAgent',
        'Hand off to another agent…'
      )}
      disabled={handOff.busy}
      onClick={handOff.open}
    />
  )
}
