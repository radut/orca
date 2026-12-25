import { createContext, useContext, useMemo } from 'react'
import type { NativeChatHandOff } from '../../pane/actions/use-native-chat-hand-off'

export type NativeChatHandOffAction = {
  open: () => void
  /** A hand-off is being prepared or its dialog is open. */
  busy: boolean
}

/** The chat's Hand off to agent, for transcript rows; null when this chat can't hand off. */
export const NativeChatHandOffContext = createContext<NativeChatHandOffAction | null>(null)

export function useNativeChatHandOffAction(): NativeChatHandOffAction | null {
  return useContext(NativeChatHandOffContext)
}

/** A stable context value, so rows re-render only when the hand-off's state changes. */
export function useNativeChatHandOffContextValue(
  handOff: NativeChatHandOff
): NativeChatHandOffAction | null {
  const { available, open } = handOff
  const busy = handOff.preparing || handOff.dialog !== null
  return useMemo(() => (available ? { open, busy } : null), [available, open, busy])
}
