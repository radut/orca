import * as z from 'zod'
import { moveTabInOrder } from '../../../../src/shared/workspace-layout/tab-groups/tab-strip-rank'
import type { DragReorderMove } from '../../components/reorder/drag-reorder-positions'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import { sessionWriteUnreadReplySchema } from '../../transport/rpc/rpc-uninterpreted-reply-schemas'
import { sessionTabsListRead } from './mobile-session-tab-read-operations'

export const sessionTabMove = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'session.tabs-move',
    method: 'session.tabs.move',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('session-tab-moved', sessionWriteUnreadReplySchema)
  })
)

const tabGroupsSchema = z.object({
  tabGroups: z.array(z.object({ id: z.string(), tabOrder: z.array(z.string()) })).optional()
})

type TabGroups = z.infer<typeof tabGroupsSchema>['tabGroups']

/** The reorder the host takes for a drop: the moved tab's group, in its visible order, moved. */
export function mobileSessionTabReorder(
  groups: TabGroups,
  move: DragReorderMove
): { targetGroupId: string; tabOrder: string[] } | null {
  const target = 'beforeId' in move ? move.beforeId : move.afterId
  const group = groups?.find(
    (candidate) => candidate.tabOrder.includes(move.movedId) && candidate.tabOrder.includes(target)
  )
  if (!group) {
    return null
  }
  const rest = group.tabOrder.filter((id) => id !== move.movedId)
  const beforeId =
    'beforeId' in move ? move.beforeId : (rest[rest.indexOf(move.afterId) + 1] ?? null)
  const tabOrder = moveTabInOrder(group.tabOrder, move.movedId, beforeId)
  return tabOrder ? { targetGroupId: group.id, tabOrder } : null
}

/** Moves a desktop tab on the host, which moves it in every window's tab bar; false when refused. */
export async function moveMobileSessionTab(
  client: RpcClient,
  worktreeId: string,
  move: DragReorderMove
): Promise<boolean> {
  const worktree = `id:${worktreeId}`
  const listed = await sessionTabsListRead.request(client, { worktree })
  if (!listed.ok) {
    return false
  }
  const parsed = tabGroupsSchema.safeParse(listed.result)
  const reorder = parsed.success ? mobileSessionTabReorder(parsed.data.tabGroups, move) : null
  if (!reorder) {
    return false
  }
  const reply = await sessionTabMove.request(client, {
    worktree,
    kind: 'reorder',
    tabId: move.movedId,
    ...reorder
  })
  return sessionTabMove.interpret(reply).accepted
}
