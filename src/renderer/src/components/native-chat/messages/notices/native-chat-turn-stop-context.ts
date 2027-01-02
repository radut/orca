import { createContext, useContext } from 'react'

/** The composer's Stop for the running turn; absent when no turn can be stopped. */
export const NativeChatTurnStopContext = createContext<(() => void) | undefined>(undefined)

export function useNativeChatTurnStop(): (() => void) | undefined {
  return useContext(NativeChatTurnStopContext)
}
