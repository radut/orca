import { BRIDGE_ADD_CONTEXT_NATIVE_VERB, BRIDGE_ADD_CONTEXT_VERB } from './bridge-add-context-verbs'
import { BRIDGE_BROWSER_NATIVE_VERBS } from './bridge-browser-verbs'
import { BRIDGE_CHAT_FORK_NATIVE_VERB, BRIDGE_CHAT_FORK_VERB } from './bridge-chat-fork-verb'
import {
  BRIDGE_READ_ALOUD_VERB,
  readAloudParamsSchema,
  readAloudResultSchema
} from './bridge-read-aloud-verb'

// Verbs the shell answers with its own native UI (browser, sheets, read aloud), kept apart from the device verbs.
export const BRIDGE_SHELL_UI_VERB_NAMES = [
  BRIDGE_ADD_CONTEXT_VERB,
  'native.browser.local',
  'native.browser.view',
  BRIDGE_READ_ALOUD_VERB,
  BRIDGE_CHAT_FORK_VERB
] as const

// Their rows in the shell's verb table.
export const BRIDGE_SHELL_UI_NATIVE_VERBS = {
  ...BRIDGE_ADD_CONTEXT_NATIVE_VERB,
  ...BRIDGE_BROWSER_NATIVE_VERBS,
  ...BRIDGE_CHAT_FORK_NATIVE_VERB,
  [BRIDGE_READ_ALOUD_VERB]: { params: readAloudParamsSchema, result: readAloudResultSchema }
} as const
