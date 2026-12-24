import type { Translate } from '../i18n/mobile-i18n'
import { mobilePermissionModeLabel } from '../bots/settings/mobile-permission-mode-copy'
import { AGENT_CHAT_PERMISSION_MODES } from '../../../src/shared/agent-launch/permissions/agent-chat-permission-mode'
import type { HostChatPreferenceSwitchKey } from '../../../src/shared/settings/host-chat-preferences'
import {
  MAX_NATIVE_CHAT_CODE_FONT_SIZE,
  MAX_NATIVE_CHAT_FONT_SIZE,
  MIN_NATIVE_CHAT_CODE_FONT_SIZE,
  MIN_NATIVE_CHAT_FONT_SIZE,
  type NativeChatAppearanceSettings
} from '../../../src/shared/native-chat/settings/native-chat-appearance-settings'
import type { HostChatSettingKey, HostChatSettings } from './host-chat-settings-model'
import { numberOptions, type HostSettingGroup, type HostSettingRow } from './host-setting-rows'

type Write = <K extends HostChatSettingKey>(key: K, value: HostChatSettings[K]) => void
type Appearance = Required<NativeChatAppearanceSettings>

function range(min: number, max: number, step = 1): number[] {
  const values: number[] = []
  for (let value = min; value <= max + 1e-9; value += step) {
    values.push(Math.round(value * 100) / 100)
  }
  return values
}

// The desktop's Settings > Chat wording, keyed the same so both catalogs share translations.
function switchCopy(key: HostChatPreferenceSwitchKey, t: Translate): string {
  switch (key) {
    case 'nativeChatTurnDiffSummary':
      return t('components.settings.nativeChat.turnDiffsTitle', 'Turn diffs')
    case 'nativeChatOpenedPullRequests':
      return t('settings.hostChatPreferences.openedPullRequests', 'Opened pull requests')
    case 'nativeChatCiResultLines':
      return t('components.settings.nativeChat.ciResultLinesTitle', 'CI result lines')
    case 'nativeChatInlineVisuals':
      return t('settings.hostChatPreferences.inlineVisuals', 'Inline visuals')
    case 'nativeChatResumeWorkOnRestart':
      return t(
        'settings.hostChatPreferences.resumeOnRestart',
        'Resume working chats after a restart'
      )
    case 'nativeChatAgentAutoRestart':
      return t('settings.hostChatPreferences.agentAutoRestart', 'Restart stopped chat agents')
    case 'nativeChatScrollToLatestOnSend':
      return t('settings.hostChatPreferences.scrollToLatest', 'Scroll to latest when sending')
    case 'nativeChatMarkNewMessages':
      return t('settings.hostChatPreferences.markNewMessages', 'Mark new messages')
    case 'nativeChatLinkPreviews':
      return t('components.settings.nativeChat.linkPreviewsTitle', 'Link previews')
    case 'nativeChatComposerSpellcheck':
      return t('settings.hostChatPreferences.spellcheck', 'Spellcheck and autocorrect')
    case 'nativeChatComposerMarkdown':
      return t('settings.hostChatPreferences.composerMarkdown', 'Format Markdown as you type')
    case 'nativeChatComposerDetails':
      return t('settings.hostChatPreferences.composerDetails', 'Display folder and branch details')
    case 'nativeChatPromptSuggestions':
      return t('components.settings.nativeChat.promptSuggestionsTitle', 'Suggested prompts')
    case 'antigravityChatNaming':
      return t('settings.chat.names.antigravity', 'Generate chat titles with Antigravity')
  }
}

function switchRow(
  settings: HostChatSettings,
  write: Write,
  key: HostChatPreferenceSwitchKey,
  t: Translate
): HostSettingRow {
  return {
    kind: 'switch',
    id: key,
    title: switchCopy(key, t),
    value: settings[key],
    onChange: (next) => write(key, next)
  }
}

function appearanceRows(
  appearance: Appearance | undefined,
  write: Write,
  t: Translate
): HostSettingRow[] {
  const set = (patch: Partial<Appearance>): void => {
    if (appearance) {
      write('nativeChatAppearance', { ...appearance, ...patch })
    }
  }
  // Matching the terminal sets these from the terminal's font, so they hide as the desktop disables them.
  const own = appearance && !appearance.matchTerminalInterface ? appearance : undefined
  const pixels = (value: number): string =>
    t('settings.hostChatPreferences.pixels', '{{count}} px', { count: value })
  return [
    {
      kind: 'switch',
      id: 'chat-match-terminal',
      title: t('settings.hostChatPreferences.matchTerminal', 'Match terminal interface'),
      value: appearance?.matchTerminalInterface,
      onChange: (next) => set({ matchTerminalInterface: next })
    },
    {
      kind: 'text',
      id: 'chat-font',
      title: t('settings.hostChatPreferences.font', 'Font'),
      value: own?.fontFamily,
      emptyLabel: t('settings.hostChatPreferences.fontDefault', 'Default'),
      message: t(
        'settings.hostChatPreferences.fontMessage',
        'A font installed on this computer. Leave empty for the default.'
      ),
      onChange: (next) => set({ fontFamily: next })
    },
    {
      kind: 'choice',
      id: 'chat-font-size',
      title: t('settings.hostChatPreferences.fontSize', 'Text size'),
      value: own === undefined ? undefined : String(own.fontSize),
      options: numberOptions(
        range(MIN_NATIVE_CHAT_FONT_SIZE, MAX_NATIVE_CHAT_FONT_SIZE),
        own?.fontSize,
        pixels
      ),
      onChange: (next) => set({ fontSize: Number(next) })
    },
    {
      kind: 'choice',
      id: 'chat-code-font-size',
      title: t('settings.hostChatPreferences.codeFontSize', 'Code size'),
      value: own === undefined ? undefined : String(own.codeFontSize),
      options: numberOptions(
        range(MIN_NATIVE_CHAT_CODE_FONT_SIZE, MAX_NATIVE_CHAT_CODE_FONT_SIZE),
        own?.codeFontSize,
        pixels
      ),
      onChange: (next) => set({ codeFontSize: Number(next) })
    },
    {
      kind: 'choice',
      id: 'chat-line-height',
      title: t('settings.hostChatPreferences.lineHeight', 'Line spacing'),
      value: own === undefined ? undefined : String(own.lineHeight),
      options: numberOptions(range(1.2, 2.2, 0.1), own?.lineHeight, (value) => value.toFixed(2)),
      onChange: (next) => set({ lineHeight: Number(next) })
    },
    {
      kind: 'choice',
      id: 'chat-width',
      title: t('settings.hostChatPreferences.width', 'Width'),
      value: appearance?.width,
      options: [
        { value: 'comfortable', label: t('settings.appearance.chat.comfortable', 'Comfortable') },
        { value: 'wide', label: t('settings.appearance.chat.wide', 'Wide') },
        { value: 'full', label: t('settings.appearance.chat.full', 'Full') }
      ],
      onChange: (next) => set({ width: next === 'wide' || next === 'full' ? next : 'comfortable' })
    },
    {
      kind: 'choice',
      id: 'chat-contrast',
      title: t('settings.appearance.chat.contrast', 'Contrast'),
      value: appearance === undefined ? undefined : String(appearance.contrast),
      options: numberOptions(range(50, 150, 10), appearance?.contrast, (value) => `${value}%`),
      onChange: (next) => set({ contrast: Number(next) })
    }
  ]
}

/** The rest of the computer's desktop Settings > Chat: its chat window, turn activity, behavior and naming. */
export function hostChatPreferenceGroups({
  settings,
  write,
  t
}: {
  settings: HostChatSettings | null
  write: Write
  t: Translate
}): HostSettingGroup[] {
  if (!settings) {
    return []
  }
  const row = (key: HostChatPreferenceSwitchKey): HostSettingRow =>
    switchRow(settings, write, key, t)
  const mode = settings.nativeChatPermissionMode
  return [
    {
      id: 'chat-permissions',
      title: t('settings.chat.permissionsTitle', 'Permissions for new chats'),
      footer: t(
        'settings.hostChatPreferences.permissionsFooter',
        'New chats only. Each agent’s own default is in the computer’s Settings → Agents.'
      ),
      rows: [
        {
          kind: 'choice',
          id: 'nativeChatPermissionMode',
          title: t('settings.hostChatPreferences.permissionMode', 'Permission'),
          value: mode,
          options: AGENT_CHAT_PERMISSION_MODES.map((value) => ({
            value,
            label: mobilePermissionModeLabel(value, t)
          })),
          onChange: (next) => {
            const picked = AGENT_CHAT_PERMISSION_MODES.find((value) => value === next)
            if (picked) {
              write('nativeChatPermissionMode', picked)
            }
          }
        }
      ]
    },
    {
      id: 'chat-window',
      title: t('settings.hostChatPreferences.windowTitle', 'Chat window on this computer'),
      footer: t(
        'settings.hostChatPreferences.windowFooter',
        'How chats look in Orca on this computer, not on this phone.'
      ),
      rows: appearanceRows(settings.nativeChatAppearance, write, t)
    },
    {
      id: 'chat-turn-activity',
      title: t('components.settings.nativeChat.turnActivityTitle', 'Turn activity'),
      rows: [
        row('nativeChatTurnDiffSummary'),
        row('nativeChatOpenedPullRequests'),
        row('nativeChatCiResultLines'),
        row('nativeChatInlineVisuals')
      ]
    },
    {
      id: 'chat-behavior',
      title: t('components.settings.nativeChat.behaviorTitle', 'Behavior'),
      footer: t(
        'settings.hostChatPreferences.behaviorFooter',
        'Message box and reading options apply in Orca on this computer.'
      ),
      rows: [
        row('nativeChatResumeWorkOnRestart'),
        row('nativeChatAgentAutoRestart'),
        row('nativeChatScrollToLatestOnSend'),
        row('nativeChatMarkNewMessages'),
        row('nativeChatLinkPreviews'),
        row('nativeChatComposerSpellcheck'),
        row('nativeChatComposerMarkdown'),
        row('nativeChatComposerDetails'),
        row('nativeChatPromptSuggestions')
      ]
    },
    {
      id: 'chat-names',
      title: t('settings.chat.names.title', 'Chat names'),
      rows: [row('antigravityChatNaming')]
    }
  ]
}
