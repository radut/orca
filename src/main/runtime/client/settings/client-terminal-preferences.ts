import { release } from 'node:os'
import {
  projectHostTerminalPreferences,
  type HostTerminalPreferenceSource
} from '../../../../shared/settings/host-terminal-preferences'
import { projectHostChatPreferences } from '../../../../shared/settings/host-chat-preferences'
import {
  selectableWindowMaterials,
  windowMaterialPreference,
  type WindowMaterial
} from '../../../../shared/app-lifecycle/windows/window-material'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { normalizeDesktopTerminalScrollbackRows } from '../../../../shared/terminal/replay/terminal-scrollback-policy'
import { TERMINAL_DEFAULT_WORD_SEPARATOR } from '../../../../shared/terminal/input/terminal-word-separator'

function drawableWindowMaterials(): readonly WindowMaterial[] {
  return selectableWindowMaterials({ platform: process.platform, osRelease: release() })
}

/** This computer's own terminal settings, which a phone edits as this computer's settings. */
export function projectTerminalPreferences(settings: HostTerminalPreferenceSource) {
  return {
    ...projectHostTerminalPreferences(settings, process.platform),
    windowMaterial: windowMaterialPreference(settings, process.platform),
    windowMaterialChoices: drawableWindowMaterials()
  }
}

/** The host-owned chat and terminal settings a phone edits as this computer's own. */
export function projectPhonePreferences(
  settings: Parameters<typeof projectHostChatPreferences>[0] & HostTerminalPreferenceSource
) {
  return { ...projectHostChatPreferences(settings), ...projectTerminalPreferences(settings) }
}

/** Desktop terminal behaviour a phone's terminal follows, resolved so absence reads as an older host. */
export function projectTerminalBehaviorSettings(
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

export function assertWindowMaterial(material: WindowMaterial | undefined): void {
  if (material !== undefined && !drawableWindowMaterials().includes(material)) {
    throw new Error('This computer cannot draw that window material.')
  }
}
