import { useCallback, useMemo, useState } from 'react'
import type { NativeChatForkWindowPreset } from './fork-window/native-chat-fork-window-choices'
import type {
  NativeChatWorktreeForkDialog,
  NativeChatWorktreeForkOpening
} from './use-native-chat-fork'

/** Which response the Fork window copies through, which menu item opened it, with which draft. */
export function useNativeChatWorktreeForkDialog(
  /** Whether a fork through this response is already opening. */
  busy: (throughItemId: string) => boolean,
  latestForkItemId: () => string | undefined
) {
  const [worktreeFork, setWorktreeFork] = useState<{
    throughItemId: string
    mode: NativeChatForkWindowPreset
    draft?: string
  } | null>(null)
  const openWorktreeFork = useCallback(
    (throughItemId: string, mode: NativeChatForkWindowPreset = 'worktree', draft?: string) => {
      // A fork already opening through it owns that point; a second dialog would start another.
      if (!busy(throughItemId)) {
        setWorktreeFork({ throughItemId, mode, ...(draft ? { draft } : {}) })
      }
    },
    [busy]
  )
  const openWorktreeForkLatest = useCallback(
    (mode: NativeChatForkWindowPreset = 'worktree'): NativeChatWorktreeForkOpening => {
      const throughItemId = latestForkItemId()
      if (!throughItemId) {
        return 'nothing'
      }
      if (busy(throughItemId)) {
        return 'pending'
      }
      openWorktreeFork(throughItemId, mode)
      return 'opened'
    },
    [busy, latestForkItemId, openWorktreeFork]
  )
  const worktreeForkDialog = useMemo<NativeChatWorktreeForkDialog | null>(
    () => (worktreeFork ? { ...worktreeFork, close: () => setWorktreeFork(null) } : null),
    [worktreeFork]
  )
  return { openWorktreeFork, openWorktreeForkLatest, worktreeForkDialog }
}
