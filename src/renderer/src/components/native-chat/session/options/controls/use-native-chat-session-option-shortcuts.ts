import { useCallback, useLayoutEffect, useMemo, useRef, type KeyboardEvent } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { keybindingMatchesAction } from '../../../../../../../shared/keybindings/matching'
import {
  shortcutProducesText,
  textInputOwnsComposition
} from '../../../../../../../shared/keybindings/text-input-shortcut-policy'
import {
  isReadOnlySessionOptionValue,
  type SessionOptionDescriptor,
  type SessionOptionsSurface
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import { nativeChatSessionChoiceLabel } from '../../../../../../../shared/native-chat/input/session-options/native-chat-session-option-labels'
import { sayNativeChatSessionOptionTranslated as say } from './native-chat-session-option-labels-text'
import { nativeChatPermissionModeLabel } from '../../../../../lib/agent-session/options/native-chat-permission-mode-labels'
import { composerPermissionChoices } from './NativeChatPermissionModePicker'
import { nextChatModeStop, steppedEffortLevel } from './native-chat-session-option-steps'
import { useNativeChatSessionOptionPicks } from './use-native-chat-session-option-picks'

// One toast for every press, so holding the chord replaces it rather than stacking.
const SHORTCUT_TOAST_ID = 'native-chat-session-option-shortcut'

function announce(message: string): void {
  toast(message, { id: SHORTCUT_TOAST_ID, duration: 1500 })
}

// A rebound chord that types a character stays typing in the prompt.
function chordTypesText(
  event: KeyboardEvent<HTMLElement>,
  platform: ReturnType<typeof getShortcutPlatform>
): boolean {
  return (
    textInputOwnsComposition(event.nativeEvent) ||
    shortcutProducesText(event.nativeEvent, platform) ||
    (event.key.length === 1 && !event.ctrlKey && !event.metaKey)
  )
}

export type NativeChatSessionOptionKeys = {
  /** Steps effort; true when the chord was the effort shortcut. */
  effort: (event: KeyboardEvent<HTMLElement>) => boolean
  /** Cycles the permission mode; true when the chord was the cycle shortcut. */
  mode: (event: KeyboardEvent<HTMLElement>) => boolean
}

/** The composer's chords for the permission mode and effort, written as the pickers write them. */
export function useNativeChatSessionOptionShortcuts(args: {
  surface: SessionOptionsSurface | null
  snapshot: readonly SessionOptionDescriptor[]
  isWorking: boolean
  /** The agent a pending harness switch goes to; its modes are the ones offered. */
  switchAgent: string | undefined
}): NativeChatSessionOptionKeys {
  const { setValue, readPending } = useNativeChatSessionOptionPicks()
  // Read through a ref: the snapshot changes with every host report.
  const latest = useRef(args)
  useLayoutEffect(() => {
    latest.current = args
  })

  const effort = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      const platform = getShortcutPlatform()
      // Effort for a pending harness switch is the switcher's, not this session's.
      if (chordTypesText(event, platform) || latest.current.switchAgent) {
        return false
      }
      const { keybindings } = useAppStore.getState()
      const direction = keybindingMatchesAction('chat.raiseEffort', event, platform, keybindings)
        ? 1
        : keybindingMatchesAction('chat.lowerEffort', event, platform, keybindings)
          ? -1
          : null
      if (direction === null) {
        return false
      }
      event.preventDefault()
      const { surface, snapshot, isWorking } = latest.current
      const descriptor = snapshot.find((entry) => entry.id === 'effort')
      if (
        event.repeat ||
        !surface ||
        !descriptor ||
        !descriptor.settable ||
        isReadOnlySessionOptionValue(descriptor) ||
        // As in the picker: only an agent session takes option writes mid-turn.
        (isWorking && descriptor.transport !== 'agent-session') ||
        readPending().has(descriptor.id)
      ) {
        return true
      }
      const level = steppedEffortLevel(descriptor, direction)
      if (level) {
        setValue(surface, descriptor.id, level.value)
        announce(
          translate('components.native-chat.composer.effortChanged', 'Effort: {{level}}', {
            level: nativeChatSessionChoiceLabel(level, say, descriptor.id)
          })
        )
      }
      return true
    },
    [readPending, setValue]
  )

  const mode = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      const platform = getShortcutPlatform()
      if (chordTypesText(event, platform)) {
        return false
      }
      const { keybindings } = useAppStore.getState()
      if (!keybindingMatchesAction('chat.cyclePermissionMode', event, platform, keybindings)) {
        return false
      }
      const { surface, snapshot, switchAgent } = latest.current
      const choices = composerPermissionChoices(snapshot, switchAgent)
      const next =
        surface && choices?.descriptor.settable
          ? nextChatModeStop({
              ...choices,
              // The host's managed policy refuses these, so the chord skips them as the menu does.
              modes: choices.modes.filter((mode) => !choices.managedModes.includes(mode)),
              interaction: snapshot.find((entry) => entry.id === 'interactionMode')
            })
          : null
      // A chat with no modes to cycle leaves the chord to focus navigation.
      if (!surface || !choices || !next) {
        return false
      }
      event.preventDefault()
      const pending = readPending()
      if (event.repeat || pending.has(choices.descriptor.id) || pending.has('interactionMode')) {
        return true
      }
      for (const write of next.writes) {
        setValue(surface, write.id, write.value)
      }
      announce(
        translate('components.native-chat.composer.permissionModeChanged', 'Mode: {{mode}}', {
          mode:
            next.stop === 'plan'
              ? translate('components.native-chat.composer.planMode', 'Plan')
              : nativeChatPermissionModeLabel(next.stop)
        })
      )
      return true
    },
    [readPending, setValue]
  )

  return useMemo(() => ({ effort, mode }), [effort, mode])
}
