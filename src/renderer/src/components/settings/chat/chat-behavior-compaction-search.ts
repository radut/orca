import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export function getChatBehaviorCompactionEntries() {
  return {
    autoResurrect: {
      targetSectionId: 'chat-auto-resurrect',
      title: translate(
        'components.settings.nativeChat.autoResurrectTitle',
        'Bring back stopped chats'
      ),
      description: translate(
        'components.settings.nativeChat.autoResurrectCopy',
        "When a chat's agent couldn't start or stopped on its own, tries again after 10 seconds, 1 minute, 5 minutes, then every 30 minutes, and resumes the same chat."
      ),
      keywords: [
        ...translateSearchKeyword(
          'components.settings.nativeChat.autoResurrectSearchRetry',
          'retry'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.autoResurrectSearchResurrect',
          'resurrect'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.autoResurrectSearchCrash',
          'crash'
        )
      ]
    },
    idleCompaction: {
      targetSectionId: 'chat-idle-compaction',
      title: translate(
        'components.settings.nativeChat.idleCompactionTitle',
        'Compact idle Claude chats'
      ),
      description: translate(
        'components.settings.nativeChat.idleCompactionCopy',
        "When a Claude chat over 200k tokens sits idle for most of an hour, compacts it before Claude's prompt cache expires, so your next message costs far less of your usage. Claude Code does the same in a terminal."
      ),
      keywords: [
        ...translateSearchKeyword(
          'components.settings.nativeChat.idleCompactionSearchCompact',
          'compact'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.idleCompactionSearchCache',
          'cache'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.idleCompactionSearchUsage',
          'usage'
        )
      ]
    },
    backgroundCompaction: {
      targetSectionId: 'chat-background-compaction',
      title: translate(
        'components.settings.nativeChat.backgroundCompactionTitle',
        'Background compaction'
      ),
      description: translate(
        'components.settings.nativeChat.backgroundCompactionCopy',
        'Prepare context summaries while the agent works in Codex, Claude, Pi, and OpenCode 2.3.1+. Precomputed summaries count toward usage even if the chat ends before compacting.'
      ),
      keywords: [
        ...translateSearchKeyword(
          'components.settings.nativeChat.backgroundCompactionSearchCompact',
          'compact'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.backgroundCompactionSearchBackground',
          'background'
        ),
        ...translateSearchKeyword(
          'components.settings.nativeChat.backgroundCompactionSearchContext',
          'context'
        )
      ]
    }
  }
}
