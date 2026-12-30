import { useCallback, useRef } from 'react'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import type { HostScreenState } from '../use-host-screen-state'
import { worktreeSleep } from '../host-screen-operations'

// The host answers before the sleep runs and reports no failure here. Its terminals get 12 s; after
// that the row shows what the host reports, even while a slow chat is still stopping.
const SLEPT_ROW_MAX_MS = 15_000

/** Sleeps a row at its owner, as desktop does; the paired desktop would sleep its own same-id row.
 *  The row is drawn asleep at once and woken again if the host refuses. */
export function useHostWorktreeSleep(
  clientForRow: (item: Worktree) => RpcClient | null,
  setSleptIds: HostScreenState['setSleptIds']
): { putWorktreeToSleep: (item: Worktree) => void; clearSleptRow: (identity: string) => void } {
  const sleptRowExpiries = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const clearSleptRow = useCallback(
    (identity: string) => {
      clearTimeout(sleptRowExpiries.current.get(identity))
      sleptRowExpiries.current.delete(identity)
      setSleptIds((prev) => {
        if (!prev.has(identity)) {
          return prev
        }
        const next = new Set(prev)
        next.delete(identity)
        return next
      })
    },
    [setSleptIds]
  )
  const putWorktreeToSleep = useCallback(
    (item: Worktree) => {
      const rowClient = clientForRow(item)
      if (!rowClient) {
        return
      }
      const identity = getWorktreeRowIdentity(item)
      clearTimeout(sleptRowExpiries.current.get(identity))
      sleptRowExpiries.current.set(
        identity,
        setTimeout(() => clearSleptRow(identity), SLEPT_ROW_MAX_MS)
      )
      setSleptIds((prev) => new Set(prev).add(identity))
      void worktreeSleep
        .request(rowClient, { worktree: `id:${item.worktreeId}` })
        .then((reply) => worktreeSleep.interpret(reply).accepted)
        .catch(() => false)
        .then((accepted) => {
          // A refused sleep must not leave the row drawn asleep.
          if (!accepted) {
            clearSleptRow(identity)
          }
        })
    },
    [clearSleptRow, clientForRow, setSleptIds]
  )
  return { putWorktreeToSleep, clearSleptRow }
}
