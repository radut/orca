import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import type { GlobalSettings } from './global-settings-types'
import {
  nativeChatMarksNewMessages,
  normalizeNativeChatAppearanceSettings,
  resolveNativeChatAppearanceSettings,
  type NativeChatAppearanceSettings
} from '../native-chat/settings/native-chat-appearance-settings'

/** Chat switches a computer keeps for its own window and chats; a phone edits them as that computer's settings. */
export const HOST_CHAT_PREFERENCE_SWITCH_KEYS = [
  'nativeChatTurnDiffSummary',
  'nativeChatOpenedPullRequests',
  'nativeChatCiResultLines',
  'nativeChatInlineVisuals',
  'nativeChatResumeWorkOnRestart',
  'nativeChatAgentAutoRestart',
  'nativeChatScrollToLatestOnSend',
  'nativeChatMarkNewMessages',
  'nativeChatLinkPreviews',
  'nativeChatComposerSpellcheck',
  'nativeChatComposerMarkdown',
  'nativeChatComposerDetails',
  'nativeChatPromptSuggestions',
  'antigravityChatNaming'
] as const satisfies readonly (keyof GlobalSettings)[]

export type HostChatPreferenceSwitchKey = (typeof HOST_CHAT_PREFERENCE_SWITCH_KEYS)[number]

/** Every chat preference a host reports and lists in `hostSettingWrites`. */
export const HOST_CHAT_PREFERENCE_KEYS = [
  ...HOST_CHAT_PREFERENCE_SWITCH_KEYS,
  'nativeChatPermissionMode',
  'nativeChatAppearance'
] as const satisfies readonly (keyof GlobalSettings)[]

/** Newly reported keys a paired browser keeps as its own, so a settings.update reply never overwrites them. */
export const HOST_CHAT_PREFERENCE_BROWSER_LOCAL_KEYS: readonly (keyof GlobalSettings)[] = [
  ...HOST_CHAT_PREFERENCE_SWITCH_KEYS.filter((key) => key !== 'nativeChatCiResultLines'),
  'nativeChatAppearance'
]

export type HostChatPreferences = Record<HostChatPreferenceSwitchKey, boolean> & {
  nativeChatAppearance: Required<NativeChatAppearanceSettings>
}

/** Only the keys read here, so the runtime store's narrower settings type fits too. */
type HostChatPreferenceSource = Partial<
  Pick<GlobalSettings, HostChatPreferenceSwitchKey | 'nativeChatAppearance'>
>

// Absent means off for these; every other switch is on unless turned off (the desktop's own reads).
const OFF_UNLESS_ON: ReadonlySet<HostChatPreferenceSwitchKey> = new Set([
  'nativeChatResumeWorkOnRestart',
  'nativeChatComposerDetails',
  'antigravityChatNaming'
])

function resolveSwitch(
  settings: HostChatPreferenceSource,
  key: HostChatPreferenceSwitchKey
): boolean {
  if (key === 'nativeChatMarkNewMessages') {
    return nativeChatMarksNewMessages(settings)
  }
  return OFF_UNLESS_ON.has(key) ? settings[key] === true : settings[key] !== false
}

/** The values this host's window and chats act on. */
export function projectHostChatPreferences(
  settings: HostChatPreferenceSource
): HostChatPreferences {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: one boolean per listed key.
  const switches = Object.fromEntries(
    HOST_CHAT_PREFERENCE_SWITCH_KEYS.map((key) => [key, resolveSwitch(settings, key)])
  ) as Record<HostChatPreferenceSwitchKey, boolean>
  return {
    ...switches,
    nativeChatAppearance: resolveNativeChatAppearanceSettings(settings.nativeChatAppearance)
  }
}

/** Partial: a client sends only the fields it changed, merged over the saved ones. */
const NativeChatAppearanceUpdate = lazyZodSchema(() =>
  z
    .object({
      fontFamily: z.string().max(256).optional(),
      fontSize: z.number().finite().optional(),
      codeFontSize: z.number().finite().optional(),
      lineHeight: z.number().finite().optional(),
      width: z.enum(['comfortable', 'wide', 'full']).optional(),
      contrast: z.number().finite().optional(),
      matchTerminalInterface: z.boolean().optional()
    })
    .strict()
)

export const HOST_CHAT_PREFERENCE_UPDATE_SHAPE = {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: one optional boolean schema per listed key.
  ...(Object.fromEntries(
    HOST_CHAT_PREFERENCE_SWITCH_KEYS.map((key) => [key, z.boolean().optional()])
  ) as Record<HostChatPreferenceSwitchKey, z.ZodOptional<z.ZodBoolean>>),
  nativeChatAppearance: NativeChatAppearanceUpdate.optional()
}

export type HostChatPreferenceUpdate = Partial<Record<HostChatPreferenceSwitchKey, boolean>> & {
  nativeChatAppearance?: Partial<NativeChatAppearanceSettings>
}

/** Merges a partial appearance change over the saved one, normalized as the desktop saves it. */
export function mergeNativeChatAppearanceUpdate(
  saved: NativeChatAppearanceSettings | undefined,
  update: Partial<NativeChatAppearanceSettings>
): NativeChatAppearanceSettings | undefined {
  return normalizeNativeChatAppearanceSettings({ ...saved, ...update })
}
