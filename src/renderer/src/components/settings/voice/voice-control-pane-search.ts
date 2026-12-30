import type { SettingsSearchEntry } from '../search/settings-search'
import { translate } from '@/i18n/i18n'
import { searchKeywords } from '../search/settings-search-keywords'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'

export const getVoiceControlSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('settings.voiceControl.search.title', 'Voice control'),
  description: translate(
    'settings.voiceControl.search.description',
    'Talk to your agents hands-free with an open mic.'
  ),
  keywords: searchKeywords([
    ['auto.components.settings.voice.pane.search.7640ed9848', 'voice'],
    ['settings.voiceControl.search.keywordControl', 'control'],
    ['settings.voiceControl.search.keywordVoiceControl', 'voice control'],
    ['settings.voiceControl.search.keywordHandsFreeHyphenated', 'hands-free'],
    ['settings.voiceControl.search.keywordHandsFree', 'hands free'],
    ['settings.voiceControl.search.keywordOpenMic', 'open mic'],
    ['settings.voiceControl.search.keywordRealtime', 'realtime'],
    ['auto.components.settings.voice.pane.search.04c25a6fb0', 'openai']
  ])
}))
