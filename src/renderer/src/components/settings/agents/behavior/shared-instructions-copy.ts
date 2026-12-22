import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { searchKeywords } from '../../search/settings-search-keywords'

export const SHARED_INSTRUCTIONS_SEARCH_ENTRY_ID = 'agents-shared-instructions'

export function getSharedInstructionsTitle(t: Translate = translate): string {
  return t('settings.agents.sharedInstructions.title', 'Standing instructions')
}

export function getSharedInstructionsDescription(t: Translate = translate): string {
  return t(
    'settings.agents.sharedInstructions.description',
    "Every new agent session on this host gets these, whatever the agent. They add to the project's and your own instruction files and never replace them; where they conflict, the project's rules win."
  )
}

export function getSharedInstructionsSearchKeywords(): string[] {
  return searchKeywords([
    { key: 'settings.agents.sharedInstructions.searchInstructions', fallback: 'instructions' },
    { key: 'settings.agents.sharedInstructions.searchRules', fallback: 'rules' },
    { key: 'settings.agents.sharedInstructions.searchPrompt', fallback: 'system prompt' },
    {
      key: 'settings.agents.sharedInstructions.searchAgentsFile',
      fallback: 'AGENTS.md',
      englishOnly: true
    },
    {
      key: 'settings.agents.sharedInstructions.searchClaudeFile',
      fallback: 'CLAUDE.md',
      englishOnly: true
    }
  ])
}

export function getSharedInstructionsSearchEntry() {
  return {
    id: SHARED_INSTRUCTIONS_SEARCH_ENTRY_ID,
    title: getSharedInstructionsTitle(),
    description: getSharedInstructionsDescription(),
    keywords: getSharedInstructionsSearchKeywords()
  }
}
