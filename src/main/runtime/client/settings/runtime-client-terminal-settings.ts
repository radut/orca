import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { normalizeDesktopTerminalScrollbackRows } from '../../../../shared/terminal/replay/terminal-scrollback-policy'
import { TERMINAL_DEFAULT_WORD_SEPARATOR } from '../../../../shared/terminal/input/terminal-word-separator'

/** The terminal settings phones mirror from this desktop. */
export function projectTerminalClientSettings(
  settings: Partial<
    Pick<
      GlobalSettings,
      | 'terminalCopyTrimsGutter'
      | 'terminalScrollOnUserInput'
      | 'terminalScrollbackRows'
      | 'terminalWordSeparator'
      | 'terminalAgentExitResumePrompt'
    >
  >
) {
  return {
    // Mobile honors this Copy option; absence from older hosts means on (#19770).
    terminalCopyTrimsGutter: settings.terminalCopyTrimsGutter !== false,
    // Mobile honors Scroll to Bottom on Input; absence from older hosts means on.
    terminalScrollOnUserInput: settings.terminalScrollOnUserInput !== false,
    // Phones size their terminal scrollback and word selection the way this desktop's terminals do.
    terminalScrollbackRows: normalizeDesktopTerminalScrollbackRows(settings.terminalScrollbackRows),
    terminalWordSeparator: settings.terminalWordSeparator ?? TERMINAL_DEFAULT_WORD_SEPARATOR,
    // Phones offer an exited agent back only while this desktop does; absence from older hosts means on.
    terminalAgentExitResumePrompt: settings.terminalAgentExitResumePrompt !== false
  }
}
