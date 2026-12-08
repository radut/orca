import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useSyncExternalStore } from 'react'
import { useShellStorage } from '../../../platform/shell-storage/shell-storage'
import { persistMirrored, subscribeMirroredKey } from '../../../storage/mirrored-storage-keys'

export const NATIVE_CHAT_QUEUE_FOLLOW_UPS_KEY = 'orca:nativeChatQueueFollowUps'

/**
 * The phone's own Queue follow-ups choice, used for every computer's chats as the desktop uses its
 * own setting. Off until chosen: a send while the agent works goes into the running turn.
 */
let value = false
// A change made while a read is in flight wins over that older read.
let changeCount = 0
let writes: Promise<void> = Promise.resolve()
const listeners = new Set<() => void>()

export function parseQueueFollowUps(raw: string | null): boolean {
  return raw === 'true'
}

function adopt(next: boolean): void {
  if (next === value) {
    return
  }
  value = next
  for (const listener of listeners) {
    listener()
  }
}

/** Rereads storage; the page calls it when the app republishes storage after a Settings change. */
export function reloadQueueFollowUps(): Promise<void> {
  const readAt = changeCount
  return writes
    .then(() => AsyncStorage.getItem(NATIVE_CHAT_QUEUE_FOLLOW_UPS_KEY))
    .then((raw) => {
      if (changeCount === readAt) {
        adopt(parseQueueFollowUps(raw))
      }
    })
    .catch(() => undefined)
}

subscribeMirroredKey(NATIVE_CHAT_QUEUE_FOLLOW_UPS_KEY, (raw, source) => {
  if (source === 'page') {
    changeCount += 1
    adopt(parseQueueFollowUps(raw))
  }
})

void reloadQueueFollowUps()

export function setQueueFollowUps(next: boolean): Promise<void> {
  changeCount += 1
  const change = changeCount
  adopt(next)
  // Queue writes so a slower earlier save cannot land after a newer one.
  const write = writes.then(() =>
    persistMirrored(NATIVE_CHAT_QUEUE_FOLLOW_UPS_KEY, next ? 'true' : 'false')
  )
  // A refused save (an app too old to hold this key) shows what storage still holds.
  writes = write.catch(() => undefined)
  return writes.then(() => {
    if (changeCount === change) {
      return reloadQueueFollowUps()
    }
    return undefined
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useQueueFollowUps(): boolean {
  return useSyncExternalStore(subscribe, () => value)
}

/** For the chat: an open page rereads the choice each time the app republishes its storage. */
export function useQueueFollowUpsFollowingShell(): boolean {
  const shellStorage = useShellStorage()
  useEffect(() => {
    if (shellStorage !== null) {
      void reloadQueueFollowUps()
    }
  }, [shellStorage])
  return useQueueFollowUps()
}
