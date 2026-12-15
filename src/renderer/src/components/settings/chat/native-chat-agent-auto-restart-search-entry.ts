import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export const NATIVE_CHAT_AGENT_AUTO_RESTART_SETTING_SECTION_ID = 'native-chat-agent-auto-restart'

/** Settings search entry for Chat → Behavior's restart-stopped-agents row. */
export function getNativeChatAgentAutoRestartSearchEntry() {
  return {
    targetSectionId: NATIVE_CHAT_AGENT_AUTO_RESTART_SETTING_SECTION_ID,
    title: translate(
      'components.settings.nativeChat.agentAutoRestartTitle',
      'Restart stopped chat agents'
    ),
    description: translate(
      'components.settings.nativeChat.agentAutoRestartCopy',
      "When a chat's agent is killed or crashes, Orca resumes it in the same session with the same settings, up to 3 times in 10 minutes. Never after /exit or Ctrl+C."
    ),
    keywords: [
      ...translateSearchKeyword(
        'components.settings.nativeChat.agentAutoRestartSearchCrash',
        'crash'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.agentAutoRestartSearchMemory',
        'out of memory'
      )
    ]
  }
}
