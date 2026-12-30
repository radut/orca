import { translate } from '@/i18n/i18n'
import { searchKeywords } from '../search/settings-search-keywords'

/** Settings search entry for Chat → Behavior's suggested prompts row. */
export function getNativeChatPromptSuggestionsSearchEntry() {
  return {
    targetSectionId: 'chat-prompt-suggestions',
    title: translate('components.settings.nativeChat.promptSuggestionsTitle', 'Suggested prompts'),
    description: translate(
      'components.settings.nativeChat.promptSuggestionsCopy',
      'Press Tab to accept. Each suggestion counts as an extra Claude or Codex request.'
    ),
    keywords: [
      ...searchKeywords([
        ['components.settings.nativeChat.promptSuggestionsSearchNext', 'next prompt'],
        ['components.settings.nativeChat.promptSuggestionsSearchGhost', 'ghost text'],
        [
          'components.settings.nativeChat.promptSuggestionsSearchAgents',
          'ACP Antigravity OpenCode Grok'
        ],
        [
          'components.settings.nativeChat.promptSuggestionsFallbackTitle',
          'Suggest next prompt for other agents'
        ]
      ]),
      // Russian wording for both the old «промпт» and the glossary «запрос» spellings; users search either.
      'Предлагаемые промпты',
      'следующий промпт',
      'следующий запрос'
    ]
  }
}
