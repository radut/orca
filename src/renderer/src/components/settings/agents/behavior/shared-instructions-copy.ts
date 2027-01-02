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
    ['settings.agents.sharedInstructions.searchInstructions', 'instructions'],
    ['settings.agents.sharedInstructions.searchRules', 'rules'],
    ['settings.agents.sharedInstructions.searchPrompt', 'system prompt'],
    ['settings.agents.sharedInstructions.searchAgentsFile', 'AGENTS.md', { englishOnly: true }],
    ['settings.agents.sharedInstructions.searchClaudeFile', 'CLAUDE.md', { englishOnly: true }]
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
