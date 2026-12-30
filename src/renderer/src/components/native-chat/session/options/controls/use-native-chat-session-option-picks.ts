import { useCallback } from 'react'
import type {
  SessionOptionsSurface,
  SessionOptionValue
} from '../../../../../../../shared/native-chat/input/native-chat-session-options'
import { useNativeChatViewGuard } from '../../../pane/ownership/native-chat-view-memory'
import { runSessionOptionSurfaceCall } from './native-chat-session-option-surface-call'

/** A descriptor write in flight; its value shows until it settles. */
export type PendingPick = { id: string; value?: SessionOptionValue }
const NO_PENDING_PICKS: ReadonlyMap<string, PendingPick> = new Map()

/** The chat's option writes in flight, shared by its pickers and shortcuts so neither races the other. */
export function useNativeChatSessionOptionPicks(): {
  pending: ReadonlyMap<string, PendingPick>
  readPending: () => ReadonlyMap<string, PendingPick>
  setValue: (surface: SessionOptionsSurface, id: string, value: SessionOptionValue) => void
  invokeAction: (surface: SessionOptionsSurface, id: string) => void
} {
  // Kept with the chat tab: a view released while a pick is being set returns still showing it pending.
  const [pending, setPending, readPending] = useNativeChatViewGuard(
    'session-option-picks',
    NO_PENDING_PICKS
  )
  const markPending = useCallback(
    (id: string) => (pick: PendingPick | null) =>
      setPending((current) => {
        const next = new Map(current)
        if (pick === null) {
          next.delete(id)
        } else {
          next.set(id, pick)
        }
        return next.size === 0 ? NO_PENDING_PICKS : next
      }),
    [setPending]
  )
  const setValue = useCallback(
    (surface: SessionOptionsSurface, id: string, value: SessionOptionValue) =>
      runSessionOptionSurfaceCall({ id, value }, markPending(id), () =>
        surface.setOption(id, value)
      ),
    [markPending]
  )
  const invokeAction = useCallback(
    (surface: SessionOptionsSurface, id: string) =>
      runSessionOptionSurfaceCall({ id }, markPending(id), () => surface.invokeAction(id)),
    [markPending]
  )
  return { pending, readPending, setValue, invokeAction }
}
