import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'

/** Settings search entry for Chat → Behavior's low-memory hold row. */
export function getNativeChatLowMemoryHoldSearchEntry() {
  return {
    targetSectionId: 'chat-low-memory-hold',
    title: translate(
      'components.settings.nativeChat.lowMemoryHoldTitle',
      'Hold new messages when memory is under'
    ),
    description: translate(
      'components.settings.nativeChat.lowMemoryHoldCopy',
      'Messages that would start or wake an agent wait until memory recovers, then go one at a time. Messages to a working agent and replies to its questions are never held.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'components.settings.nativeChat.lowMemoryHoldSearchMemory',
        'memory'
      ),
      ...translateSearchKeyword('components.settings.nativeChat.lowMemoryHoldSearchRam', 'RAM')
    ]
  }
}
