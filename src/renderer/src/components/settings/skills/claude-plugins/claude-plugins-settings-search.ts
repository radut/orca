import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const getClaudePluginsSettingsSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('settings.claudePlugins.title', 'Claude Code Plugins'),
    description: translate(
      'settings.claudePlugins.description',
      'Install, update and turn on Claude Code plugins and their marketplaces.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.claudePlugins.keywordPlugins', 'plugins'),
      ...translateSearchKeyword('settings.claudePlugins.keywordMarketplace', 'marketplace'),
      ...translateSearchKeyword('settings.claudePlugins.keywordClaude', 'claude'),
      ...translateSearchKeyword('settings.claudePlugins.keywordSkills', 'skills')
    ]
  }
])
