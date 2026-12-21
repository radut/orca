import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import type { ComposerAutocomplete } from '../../../../../../shared/native-chat/input/composer/native-chat-composer-autocomplete'

export type ShownMentionRows = { rows: readonly string[]; query: string | null; value?: string }

/** The highlight after the `@` rows change: rows that arrive with no edit (a list read late) keep
 *  the highlighted row, so Enter never picks a row that moved under it. */
export function keptMentionHighlight(
  shown: ShownMentionRows | null,
  rows: readonly string[],
  query: string | null,
  active: number
): number {
  if (query === null || !shown || shown.rows === rows || shown.query !== query || !shown.value) {
    return active
  }
  const kept = rows.indexOf(shown.value)
  return kept === -1 ? active : kept
}

export type ComposerCaretState = {
  caret: number
  activeSuggestion: number
  setActiveSuggestion: Dispatch<SetStateAction<number>>
}

export function useNativeChatKeptMentionHighlight(
  rows: readonly string[],
  autocomplete: ComposerAutocomplete,
  caretState: ComposerCaretState | undefined
): void {
  const query = autocomplete.mode === 'mention' ? (autocomplete.query ?? '') : null
  const shown = useRef<ShownMentionRows | null>(null)
  const active = caretState?.activeSuggestion ?? 0
  const setActive = caretState?.setActiveSuggestion
  // Why layout: the moved highlight replaces the old one before the menu paints.
  useLayoutEffect(() => {
    const index = keptMentionHighlight(shown.current, rows, query, active)
    shown.current = { rows, query, value: rows[Math.min(index, rows.length - 1)] }
    if (index !== active) {
      setActive?.(index)
    }
  }, [rows, query, active, setActive])
}
