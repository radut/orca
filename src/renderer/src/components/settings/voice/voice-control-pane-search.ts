import type { SettingsSearchEntry } from '../search/settings-search'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'

export const getVoiceControlSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('auto.components.settings.voice.pane.search.37e26bbd94', 'Voice control'),
  description: translate(
    'auto.components.settings.voice.pane.search.797db8a2ad',
    'Talk to your agents hands-free with an open mic.'
  ),
  keywords: [
    ...translateSearchKeyword('auto.components.settings.voice.pane.search.7640ed9848', 'voice'),
    ...translateSearchKeyword('auto.components.settings.voice.pane.search.52216ee03b', 'control'),
    ...translateSearchKeyword(
      'auto.components.settings.voice.pane.search.6df24eff92',
      'voice control'
    ),
    ...translateSearchKeyword(
      'auto.components.settings.voice.pane.search.decb067e17',
      'hands-free'
    ),
    ...translateSearchKeyword(
      'auto.components.settings.voice.pane.search.763dce1026',
      'hands free'
    ),
    ...translateSearchKeyword('auto.components.settings.voice.pane.search.a493d3131e', 'open mic'),
    ...translateSearchKeyword('auto.components.settings.voice.pane.search.cbcb82fd2e', 'realtime'),
    ...translateSearchKeyword('auto.components.settings.voice.pane.search.04c25a6fb0', 'openai')
  ]
}))
