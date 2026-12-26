import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { subscribeToNativeChatComposerDraft } from '../../../../store/native-chat/drafts/native-chat-composer-draft-store'
import { nativeChatPastedTextAdmission } from '../../paste/native-chat-composer-pasted-text-references'

const EMPTY: readonly string[] = []
/** A refused send (a session option still being applied) is tried again this much later, not in a loop. */
const REFUSED_RETRY_MS = 2_000
const heldByPane = new Map<string, readonly string[]>()
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Goes ahead of the messages waiting now: a restart's history prompt, which they build on. */
export function prependNativeChatHeldSend(paneKey: string, text: string): void {
  if (text.trim() === '') {
    return
  }
  heldByPane.set(paneKey, [text, ...(heldByPane.get(paneKey) ?? EMPTY)])
  notify()
}

/** Takes back one held message, as a refused restart does with its history prompt. */
export function removeNativeChatHeldSend(paneKey: string, text: string): void {
  const held = heldByPane.get(paneKey) ?? EMPTY
  const at = held.indexOf(text)
  if (at === -1) {
    return
  }
  const rest = held.filter((_, index) => index !== at)
  if (rest.length === 0) {
    heldByPane.delete(paneKey)
  } else {
    heldByPane.set(paneKey, rest)
  }
  notify()
}

export function discardNativeChatHeldSends(paneKey: string): void {
  if (heldByPane.delete(paneKey)) {
    notify()
  }
}

function takeNativeChatHeldSends(paneKey: string): readonly string[] {
  const held = heldByPane.get(paneKey) ?? EMPTY
  if (held.length > 0) {
    heldByPane.delete(paneKey)
    notify()
  }
  return held
}

export function useNativeChatHeldSends(paneKey: string): readonly string[] {
  const read = useCallback(() => heldByPane.get(paneKey) ?? EMPTY, [paneKey])
  return useSyncExternalStore(subscribe, read, read)
}

/** Sends the held messages, in order, once the agent is back and the composer can write again. */
export function useDeliverNativeChatHeldSends(
  paneKey: string,
  blocked: boolean,
  send: (retry: { text: string }) => boolean
): void {
  const held = useNativeChatHeldSends(paneKey)
  // The latest sender, read when a send runs: a draft edit replaces it and must not restart the retry pause.
  const sendNow = useEffectEvent(send)
  // A send the composer refused is tried again after a pause, a paste settling or the next block-and-return, so a
  // refusal cannot spin.
  const stalled = useRef(false)
  const [retry, setRetry] = useState(0)
  // A paste still saving in the composer refuses every send; its end is a return too.
  const pasteWait = useRef<(() => void) | null>(null)
  const endPasteWait = useCallback(() => {
    pasteWait.current?.()
    pasteWait.current = null
  }, [])
  useEffect(() => endPasteWait, [endPasteWait, paneKey])
  useEffect(() => {
    if (blocked) {
      stalled.current = false
      endPasteWait()
      return undefined
    }
    if (held.length === 0) {
      return undefined
    }
    if (!stalled.current) {
      const texts = takeNativeChatHeldSends(paneKey)
      // In order: once one is refused, the rest wait behind it.
      const refused = texts.findIndex((text) => !sendNow({ text }))
      if (refused === -1) {
        return undefined
      }
      stalled.current = true
      heldByPane.set(paneKey, [...texts.slice(refused), ...(heldByPane.get(paneKey) ?? EMPTY)])
      notify()
    }
    // A paste saving, or one that failed until the user removes or repairs it, refuses every send.
    if (nativeChatPastedTextAdmission(paneKey) !== null) {
      endPasteWait()
      pasteWait.current = subscribeToNativeChatComposerDraft(paneKey, () => {
        if (nativeChatPastedTextAdmission(paneKey) === null) {
          endPasteWait()
          stalled.current = false
          setRetry((count) => count + 1)
        }
      })
      return undefined
    }
    const timer = setTimeout(() => {
      stalled.current = false
      setRetry((count) => count + 1)
    }, REFUSED_RETRY_MS)
    return () => clearTimeout(timer)
  }, [blocked, held, paneKey, retry, endPasteWait])
}
