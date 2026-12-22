import { Platform } from 'react-native'
import { hostOs } from '../host-os'

// Android double-tap selection can mistake successive scroll flicks for word selection.
export function inlineTextSelectionAllowed(os: string): boolean {
  return os !== 'android'
}

export const INLINE_TEXT_SELECTION = inlineTextSelectionAllowed(Platform.OS)

// The phone page outside Android: a long press on words selects them rather than opening the message's actions.
export const LONG_PRESS_SELECTS_WORDS = Platform.OS === 'web' && hostOs() !== 'android'
