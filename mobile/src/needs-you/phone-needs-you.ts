// "Next" on the phone: what waits on the owner on every connected computer, oldest first, opened as its push would.
import {
  NeedsYouListResultSchema,
  nextNeedsYou,
  type NeedsYouHostEntry
} from '#shared/needs-you/needs-you-queue'
import { bindDeferredRpcOperation, defineRpcOperation } from '../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../transport/rpc/rpc-operation-result-reader'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import {
  getNotificationNavigationTarget,
  type NotificationNavigationTarget
} from '../notifications/navigation/notification-routing'

const needsYouListRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'needsYou.list',
    method: 'needsYou.list',
    acceptance: 'object-result-or-null',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('needs-you-list', NeedsYouListResultSchema)
  })
)

export type PhoneNeedsYouEntry = NeedsYouHostEntry & { hostId: string }

/** Every connected computer's list; one that is too old, offline or slow adds nothing. */
export async function readPhoneNeedsYou(
  clients: readonly { hostId: string; client: RpcClient }[]
): Promise<PhoneNeedsYouEntry[]> {
  const perHost = await Promise.all(
    clients.map(async ({ hostId, client }) => {
      try {
        const listed = needsYouListRead.interpret(await needsYouListRead.request(client))
        return (listed?.entries ?? []).map((entry) => ({
          ...entry,
          hostId,
          key: `${hostId}/${entry.key}`
        }))
      } catch {
        return []
      }
    })
  )
  return perHost.flat()
}

/** Where tapping it goes: the agent's pane, or the bot's home with its access request open. */
export function phoneNeedsYouTarget(
  entry: PhoneNeedsYouEntry
): NotificationNavigationTarget | null {
  return getNotificationNavigationTarget({
    hostId: entry.hostId,
    worktreeId: entry.worktreeId,
    paneKey: entry.paneKey,
    accessRequestId: entry.accessRequestId
  })
}

/** Only what the phone can open counts, in the badge as in "Next". */
export function openablePhoneNeedsYou(
  entries: readonly PhoneNeedsYouEntry[]
): PhoneNeedsYouEntry[] {
  return entries.filter((entry) => phoneNeedsYouTarget(entry)?.sessionTarget)
}

let lastOpenedKey: string | null = null

/** The entry after the one "Next" last opened, wrapping to the oldest; null when nothing waits. */
export function takeNextPhoneNeedsYou(
  entries: readonly PhoneNeedsYouEntry[]
): PhoneNeedsYouEntry | null {
  const next = nextNeedsYou(openablePhoneNeedsYou(entries), lastOpenedKey)
  lastOpenedKey = next?.key ?? null
  return next
}
