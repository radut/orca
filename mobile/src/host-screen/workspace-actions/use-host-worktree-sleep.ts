import { useCallback } from 'react'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import type { HostScreenState } from '../use-host-screen-state'
import { worktreeSleep } from '../host-screen-operations'

/** Sleeps a row at its owner, as desktop does; the paired desktop would sleep its own same-id row.
 *  The row is drawn asleep at once and woken again if the host refuses. */
export function useHostWorktreeSleep(
  clientForRow: (item: Worktree) => RpcClient | null,
  setSleptIds: HostScreenState['setSleptIds']
): (item: Worktree) => void {
  return useCallback(
    (item: Worktree) => {
      const rowClient = clientForRow(item)
      if (!rowClient) {
        return
      }
      const identity = getWorktreeRowIdentity(item)
      setSleptIds((prev) => new Set(prev).add(identity))
      void worktreeSleep
        .request(rowClient, { worktree: `id:${item.worktreeId}` })
        .then((reply) => worktreeSleep.interpret(reply).accepted)
        .catch(() => false)
        .then((accepted) => {
          // A refused sleep must not leave the row drawn asleep.
          if (!accepted) {
            setSleptIds((prev) => {
              const next = new Set(prev)
              next.delete(identity)
              return next
            })
          }
        })
    },
    [clientForRow, setSleptIds]
  )
}
