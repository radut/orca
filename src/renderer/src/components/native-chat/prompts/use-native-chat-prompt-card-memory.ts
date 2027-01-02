import { useState } from 'react'

/** The shown question card's picks and typed text, kept while the card is hidden by an exit, a phone or
 *  a transcript read; ended or replaced while this window can answer (`settled`), it is replaced, so the
 *  same question asked again starts clear. */
export function useNativeChatPromptCardMemory(
  occurrenceKey: string | null,
  settled: boolean
): Map<string, unknown> {
  const [held, setHeld] = useState<{ owner: string | null; memory: Map<string, unknown> }>(() => ({
    owner: null,
    memory: new Map()
  }))
  // Chosen during render: the new card's form reads its saved answers in its first render, before any effect runs.
  if (settled && held.owner !== occurrenceKey) {
    const next = { owner: occurrenceKey, memory: new Map<string, unknown>() }
    setHeld(next)
    return next.memory
  }
  return held.memory
}
