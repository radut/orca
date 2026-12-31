import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { searchKeywords } from '../../search/settings-search-keywords'

export const getClaudePluginsSettingsSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('settings.claudePlugins.title', 'Claude Code Plugins'),
    description: translate(
      'settings.claudePlugins.description',
      'Install, update and turn on Claude Code plugins and their marketplaces.'
    ),
    keywords: searchKeywords([
      ['settings.claudePlugins.keywordPlugins', 'plugins'],
      ['settings.claudePlugins.keywordMarketplace', 'marketplace'],
      ['settings.claudePlugins.keywordClaude', 'claude'],
      ['settings.claudePlugins.keywordSkills', 'skills']
    ])
  }
])
