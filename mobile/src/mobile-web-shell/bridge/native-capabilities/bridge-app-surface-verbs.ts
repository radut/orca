import { BRIDGE_ADD_CONTEXT_NATIVE_VERB, BRIDGE_ADD_CONTEXT_VERB } from './bridge-add-context-verbs'
import { BRIDGE_BROWSER_NATIVE_VERBS, BRIDGE_BROWSER_VERB_NAMES } from './bridge-browser-verbs'
import { BRIDGE_CHAT_FORK_NATIVE_VERB, BRIDGE_CHAT_FORK_VERB } from './bridge-chat-fork-verb'

// Verbs the app serves with its own surfaces over the page: the phone-drawn browser and the Fork and Add context sheets.
export const BRIDGE_APP_SURFACE_VERB_NAMES = [
  ...BRIDGE_BROWSER_VERB_NAMES,
  BRIDGE_CHAT_FORK_VERB,
  BRIDGE_ADD_CONTEXT_VERB
] as const
export const BRIDGE_APP_SURFACE_NATIVE_VERBS = {
  ...BRIDGE_BROWSER_NATIVE_VERBS,
  ...BRIDGE_CHAT_FORK_NATIVE_VERB,
  ...BRIDGE_ADD_CONTEXT_NATIVE_VERB
}
