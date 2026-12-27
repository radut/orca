import type { Translate } from '../i18n/mobile-i18n'
import type { HostTerminalPreferenceKey } from '../../../src/shared/settings/host-terminal-preferences'

// The computer's desktop terminal settings, worded as its Settings shows them.
export function hostTerminalEnumLabel(
  key: HostTerminalPreferenceKey,
  value: string,
  t: Translate
): string {
  switch (value) {
    case 'auto':
      return t('settings.hostTerminalPreferences.auto', 'Auto')
    case 'on':
      return t('settings.hostTerminalPreferences.on', 'On')
    case 'off':
      return t('settings.hostTerminalPreferences.off', 'Off')
    case 'bar':
      return t('settings.hostTerminalPreferences.cursorBar', 'Bar')
    case 'block':
      return t('settings.hostTerminalPreferences.cursorBlock', 'Block')
    case 'underline':
      return t('settings.hostTerminalPreferences.cursorUnderline', 'Underline')
    case 'translucent':
      return t('settings.hostTerminalPreferences.materialTranslucent', 'Translucent')
    case 'blur':
      return t('settings.hostTerminalPreferences.materialBlur', 'Blur')
    case 'true':
      return t('settings.hostTerminalPreferences.optionBoth', 'Both Option keys')
    case 'false':
      return t('settings.hostTerminalPreferences.optionNeither', 'Neither (types symbols)')
    case 'left':
      return t('settings.hostTerminalPreferences.optionLeft', 'Left Option only')
    case 'right':
      return t('settings.hostTerminalPreferences.optionRight', 'Right Option only')
    default:
      return value
  }
}

export function hostTerminalPreferenceTitle(key: HostTerminalPreferenceKey, t: Translate): string {
  switch (key) {
    case 'terminalFontFamily':
      return t('settings.hostTerminalPreferences.fontFamily', 'Font')
    case 'terminalFontSize':
      return t('settings.hostTerminalPreferences.fontSize', 'Font size')
    case 'terminalFontWeight':
      return t('settings.hostTerminalPreferences.fontWeight', 'Font weight')
    case 'terminalFontWeightBold':
      return t('settings.hostTerminalPreferences.fontWeightBold', 'Bold font weight')
    case 'terminalLineHeight':
      return t('settings.hostTerminalPreferences.lineHeight', 'Line height')
    case 'terminalLigatures':
      return t('settings.hostTerminalPreferences.ligatures', 'Ligatures')
    case 'terminalCursorStyle':
      return t('settings.hostTerminalPreferences.cursorStyle', 'Cursor shape')
    case 'terminalCursorBlink':
      return t('settings.hostTerminalPreferences.cursorBlink', 'Blinking cursor')
    case 'terminalCursorOpacity':
      return t('settings.hostTerminalPreferences.cursorOpacity', 'Cursor opacity')
    case 'windowMaterial':
      return t('settings.hostTerminalPreferences.windowMaterial', 'Window material')
    case 'terminalBackgroundOpacity':
      return t('settings.hostTerminalPreferences.backgroundOpacity', 'Background opacity')
    case 'terminalPaddingX':
      return t('settings.hostTerminalPreferences.paddingX', 'Horizontal padding')
    case 'terminalPaddingY':
      return t('settings.hostTerminalPreferences.paddingY', 'Vertical padding')
    case 'terminalMouseHideWhileTyping':
      return t('settings.hostTerminalPreferences.mouseHide', 'Hide mouse while typing')
    case 'terminalInactivePaneOpacity':
      return t('settings.hostTerminalPreferences.inactivePaneOpacity', 'Inactive pane opacity')
    case 'terminalDividerThicknessPx':
      return t('settings.hostTerminalPreferences.dividerThickness', 'Divider thickness')
    case 'terminalDividerColorDark':
      return t('settings.hostTerminalPreferences.dividerColorDark', 'Divider color in dark mode')
    case 'terminalDividerColorLight':
      return t('settings.hostTerminalPreferences.dividerColorLight', 'Divider color in light mode')
    case 'terminalDefaultShellArgs':
      return t('settings.hostTerminalPreferences.shellArgs', 'Shell arguments')
    case 'claudeCodeThemeSync':
      return t('settings.hostTerminalPreferences.claudeCodeThemeSync', 'Sync Claude Code theme')
    case 'terminalGpuAcceleration':
      return t('settings.hostTerminalPreferences.gpu', 'GPU acceleration')
    case 'terminalBoldBrightColors':
      return t('settings.hostTerminalPreferences.boldBright', 'Bright colors for bold text')
    case 'terminalInlineImages':
      return t('settings.hostTerminalPreferences.inlineImages', 'Inline images')
    case 'terminalDroppedImagesPreview':
      return t('settings.hostTerminalPreferences.droppedImages', 'Preview dropped images')
    case 'terminalMinimumContrastRatio':
      return t('settings.hostTerminalPreferences.contrast', 'Color contrast')
    case 'terminalScrollOnUserInput':
      return t('settings.hostTerminalPreferences.scrollOnInput', 'Scroll to bottom when typing')
    case 'terminalFocusFollowsMouse':
      return t('settings.hostTerminalPreferences.focusFollowsMouse', 'Focus follows mouse')
    case 'terminalClipboardOnSelect':
      return t('settings.hostTerminalPreferences.copyOnSelect', 'Copy on select')
    case 'terminalCopyTrimsGutter':
      return t('settings.hostTerminalPreferences.copyTrimsGutter', 'Trim gutter when copying')
    case 'terminalAllowOsc52Clipboard':
      return t('settings.hostTerminalPreferences.osc52', 'Let programs write the clipboard')
    case 'terminalRightClickToPaste':
      return t('settings.hostTerminalPreferences.rightClickPaste', 'Right-click to paste')
    case 'terminalAgentExitResumePrompt':
      return t('settings.hostTerminalPreferences.agentExitResume', 'Offer to resume exited agents')
    case 'terminalScrollSensitivity':
      return t('settings.hostTerminalPreferences.scrollSpeed', 'Scroll speed')
    case 'terminalFastScrollSensitivity':
      return t('settings.hostTerminalPreferences.fastScrollSpeed', 'Fast scroll speed')
    case 'terminalTuiScrollSensitivity':
      return t(
        'settings.hostTerminalPreferences.tuiScrollSpeed',
        'Scroll speed in full-screen apps'
      )
    case 'terminalScrollbackRows':
      return t('settings.hostTerminalPreferences.scrollback', 'Scrollback')
    case 'terminalWordSeparator':
      return t('settings.hostTerminalPreferences.wordSeparator', 'Word separators')
    case 'terminalDefaultShell':
      return t('settings.hostTerminalPreferences.defaultShell', 'Shell')
    case 'terminalWindowsShell':
      return t('settings.hostTerminalPreferences.windowsShell', 'Shell')
    case 'terminalWindowsPowerShellImplementation':
      return t('settings.hostTerminalPreferences.powershell', 'PowerShell')
    case 'terminalMacOptionAsAlt':
      return t('settings.hostTerminalPreferences.optionAsAlt', 'Option key as Alt')
    case 'terminalJISYenToBackslash':
      return t('settings.hostTerminalPreferences.jisYen', 'Type ¥ as backslash')
  }
}

export function hostTerminalEmptyLabel(key: HostTerminalPreferenceKey, t: Translate): string {
  return key === 'terminalDefaultShell'
    ? t('settings.hostTerminalPreferences.systemShell', 'System shell')
    : t('settings.hostTerminalPreferences.default', 'Default')
}
