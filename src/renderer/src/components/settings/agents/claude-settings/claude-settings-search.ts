import { translate } from '@/i18n/i18n'
import { searchKeywords } from '../../search/settings-search-keywords'
import { CLAUDE_SETTINGS_SECTION_ID } from './claude-settings-section-id'

export function getClaudeSettingsSearchEntry() {
  return {
    targetSectionId: CLAUDE_SETTINGS_SECTION_ID,
    title: translate('settings.claudeSettings.title', 'Claude Code settings files'),
    description: translate(
      'settings.claudeSettings.searchDescription',
      "Edit permission rules and hooks in Claude's settings.json for your user and each project."
    ),
    keywords: searchKeywords([
      ['settings.claudeSettings.permissionsTitle', 'Permission rules'],
      ['settings.claudeSettings.hooksTitle', 'Hooks'],
      ['settings.claudeSettings.searchSettingsJson', 'settings.json', { englishOnly: true }],
      [
        'settings.claudeSettings.searchSettingsLocalJson',
        'settings.local.json',
        { englishOnly: true }
      ],
      ['settings.claudeSettings.searchClaude', 'claude', { englishOnly: true }]
    ])
  }
}
