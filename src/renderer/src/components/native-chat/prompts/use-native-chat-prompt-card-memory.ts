import { useLayoutEffect, useRef, useState } from 'react'

/** The shown question card's picks and typed text, kept while the card is hidden by an exit, a phone or
 *  a transcript read; ended or replaced while this window can answer (`settled`), it is cleared, so the
 *  same question asked again starts clear. */
export function useNativeChatPromptCardMemory(
  occurrenceKey: string | null,
  settled: boolean
): Map<string, unknown> {
  const [memory] = useState(() => new Map<string, unknown>())
  const ownerRef = useRef<string | null>(null)
  // Layout effect: clear before the new card's form saves its first state.
  useLayoutEffect(() => {
    if (settled && ownerRef.current !== occurrenceKey) {
      ownerRef.current = occurrenceKey
      memory.clear()
    }
  }, [settled, occurrenceKey, memory])
  return memory
}
