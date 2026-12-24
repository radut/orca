import { useSyncExternalStore } from 'react'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import { nativeChatRowCopyText } from './native-chat-message-copy-text'
import { useAppStore } from '@/store'

const SHOWN_MESSAGES = 30
const SHOWN_CHARS = 2_000

export type NativeChatPendingForkMessage = { id: string; mine: boolean; text: string }

/** What a fork's tab shows until its chat exists: where it came from and what it copies. */
export type NativeChatPendingFork = {
  name?: string
  sourceLabel: string
  messages: readonly NativeChatPendingForkMessage[]
  /** Why the fork failed; the tab keeps it with Retry and Close. */
  failure?: string
  retry?: () => void
}

const pending = new Map<string, NativeChatPendingFork>()
const listeners = new Set<() => void>()

function publish(): void {
  for (const listener of listeners) {
    listener()
  }
}

/** The source's rows through the fork point, as plain text, newest last. */
export function nativeChatPendingForkMessages(
  messages: readonly NativeChatMessage[] | undefined,
  throughItemId: string
): NativeChatPendingForkMessage[] {
  if (!messages) {
    return []
  }
  const through = messages.findLastIndex((message) => message.id === throughItemId)
  const copied = through === -1 ? messages : messages.slice(0, through + 1)
  const shown: NativeChatPendingForkMessage[] = []
  for (let index = copied.length - 1; index >= 0 && shown.length < SHOWN_MESSAGES; index -= 1) {
    const message = copied[index]
    if (message.role !== 'user' && message.role !== 'assistant') {
      continue
    }
    const text = nativeChatRowCopyText(message).trim()
    if (text) {
      shown.push({
        id: message.id,
        mine: message.role === 'user',
        text: text.slice(0, SHOWN_CHARS)
      })
    }
  }
  return shown.toReversed()
}

/** The source chat's name and the rows a fork copies, read at the click for the fork's tab. */
export function nativeChatForkPendingShown(
  chat: { tabId: string; messages?: readonly NativeChatMessage[] },
  throughItemId: string
): { sourceLabel: string; messages: NativeChatPendingForkMessage[] } {
  const tab = useAppStore.getState().getTab(chat.tabId)
  return {
    sourceLabel: tab?.customLabel || tab?.label || '',
    messages: nativeChatPendingForkMessages(chat.messages, throughItemId)
  }
}

export function showNativeChatPendingFork(sessionId: string, fork: NativeChatPendingFork): void {
  pending.set(sessionId, fork)
  publish()
}

export function updateNativeChatPendingFork(
  sessionId: string,
  change: Partial<NativeChatPendingFork>
): void {
  const current = pending.get(sessionId)
  if (current) {
    const next = { ...current, ...change }
    if ('failure' in change && change.failure === undefined) {
      delete next.failure
    }
    pending.set(sessionId, next)
    publish()
  }
}

export function readNativeChatPendingFork(sessionId: string): NativeChatPendingFork | undefined {
  return pending.get(sessionId)
}

export function forgetNativeChatPendingFork(sessionId: string): void {
  if (pending.delete(sessionId)) {
    publish()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useNativeChatPendingFork(sessionId: string): NativeChatPendingFork | undefined {
  return useSyncExternalStore(
    subscribe,
    () => pending.get(sessionId),
    () => undefined
  )
}
