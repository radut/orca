// "New in …" cards take turns by session: the first to open keeps it, the others wait for a later start.
import { useSyncExternalStore } from 'react'
import { createListenerSet } from '#shared/collections/listener-set'

type Announcement = 'bots' | 'fleet'

let holder: Announcement | null = null
const listeners = createListenerSet()

/** Claims this session for `announcement` unless another already opened in it. */
export function takeAnnouncementSession(announcement: Announcement): void {
  if (holder === null) {
    holder = announcement
    listeners.notify()
  }
}

/** Whether `announcement` may open this session: none other has opened. */
export function useAnnouncementSessionFree(announcement: Announcement): boolean {
  return useSyncExternalStore(
    listeners.subscribe,
    () => holder === null || holder === announcement,
    () => true
  )
}
