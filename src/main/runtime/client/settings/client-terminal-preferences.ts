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
import { withoutClientReadableSettings } from './client-readable-settings'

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
  return withoutClientReadableSettings({
    ...projectHostChatPreferences(settings),
    ...projectTerminalPreferences(settings)
  })
}

export function assertWindowMaterial(material: WindowMaterial | undefined): void {
  if (material !== undefined && !drawableWindowMaterials().includes(material)) {
    throw new Error('This computer cannot draw that window material.')
  }
}
