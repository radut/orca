import {
  REMOTE_OWNED_ITEM_KINDS,
  type RemoteOwnedWorkerMail,
  type RemoteOwnedWorkerState
} from '../../../../../shared/orchestration/remote-owned-wire'
import { OrchestrationError } from '../../orchestration-error'
import type { PulledRemoteOwnedItem } from './remote-owned-import'

type ParsedItem =
  | { kind: 'worker_mail'; value: RemoteOwnedWorkerMail }
  | { kind: 'worker_state'; value: RemoteOwnedWorkerState }

export function parseRemoteOwnedItem(item: PulledRemoteOwnedItem): ParsedItem {
  let json: unknown
  try {
    json = JSON.parse(item.payload)
  } catch {
    throw unreadable(item, 'its payload is not JSON')
  }
  const parsed = parseKind(item.kind, json)
  if (!parsed) {
    throw unreadable(item, `its kind ${item.kind ?? '(none)'} is not one this Orca reads`)
  }
  if (!parsed.success) {
    throw unreadable(item, `its payload does not match ${item.kind}: ${parsed.error}`)
  }
  if (parsed.item.value.id !== item.messageId) {
    throw unreadable(item, `its payload names ${parsed.item.value.id}`)
  }
  return parsed.item
}

function parseKind(
  kind: string | undefined,
  json: unknown
): { success: true; item: ParsedItem } | { success: false; error: string } | undefined {
  if (kind === 'worker_mail') {
    const result = REMOTE_OWNED_ITEM_KINDS.worker_mail.safeParse(json)
    return result.success
      ? { success: true, item: { kind, value: result.data } }
      : { success: false, error: result.error.issues[0]?.message ?? 'invalid' }
  }
  if (kind === 'worker_state') {
    const result = REMOTE_OWNED_ITEM_KINDS.worker_state.safeParse(json)
    return result.success
      ? { success: true, item: { kind, value: result.data } }
      : { success: false, error: result.error.issues[0]?.message ?? 'invalid' }
  }
  return undefined
}

export function unreadable(item: PulledRemoteOwnedItem, why: string): OrchestrationError {
  return new OrchestrationError(
    'invalid_argument',
    `Queue item ${item.messageId} (sequence ${item.sequence}) from a paired server was not imported: ${why}.`
  )
}
