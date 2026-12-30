import { translate } from '@/i18n/i18n'
import { searchKeywords, translateSearchKeyword } from '../../search/settings-search-keywords'
import { CLAUDE_SETTINGS_SECTION_ID } from './claude-settings-section-id'

export function getClaudeSettingsSearchEntry() {
  return {
    targetSectionId: CLAUDE_SETTINGS_SECTION_ID,
    title: translate('settings.claudeSettings.title', 'Claude Code settings files'),
    description: translate(
      'settings.claudeSettings.searchDescription',
      "Edit permission rules and hooks in Claude's settings.json for your user and each project."
    ),
    keywords: [
      ...translateSearchKeyword('settings.claudeSettings.permissionsTitle', 'Permission rules'),
      ...translateSearchKeyword('settings.claudeSettings.hooksTitle', 'Hooks'),
      ...searchKeywords([
        {
          key: 'settings.claudeSettings.searchSettingsJson',
          fallback: 'settings.json',
          englishOnly: true
        },
        {
          key: 'settings.claudeSettings.searchSettingsLocalJson',
          fallback: 'settings.local.json',
          englishOnly: true
        },
        { key: 'settings.claudeSettings.searchClaude', fallback: 'claude', englishOnly: true }
      ])
    ]
  }
}
