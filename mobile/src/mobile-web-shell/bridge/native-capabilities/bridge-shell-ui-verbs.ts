import { BRIDGE_BROWSER_NATIVE_VERBS } from './bridge-browser-verbs'
import { BRIDGE_CHAT_ACT_NATIVE_VERB, BRIDGE_CHAT_ACT_VERB } from './bridge-chat-act-verb'

// Verbs the shell answers with its own native UI (browser, sheets, read aloud), kept apart from the device verbs.
export const BRIDGE_SHELL_UI_VERB_NAMES = [
  BRIDGE_CHAT_ACT_VERB,
  'native.browser.local',
  'native.browser.view'
] as const

// Their rows in the shell's verb table.
export const BRIDGE_SHELL_UI_NATIVE_VERBS = {
  ...BRIDGE_CHAT_ACT_NATIVE_VERB,
  ...BRIDGE_BROWSER_NATIVE_VERBS
} as const
