import {
  includesComposedSearchText,
  toComposedSearchQuery
} from '../../../../src/shared/quick-open/quick-open-path-search'

// Each word may match the label or the subtitle, like the home Desktops search.
export function filterPickerOptions<T extends { label: string; subtitle?: string }>(
  options: readonly T[],
  query: string
): T[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const searchWords = words.map(toComposedSearchQuery)
  return options.filter((option) => {
    const text = `${option.label} ${option.subtitle ?? ''}`.toLocaleLowerCase()
    return searchWords.every((word) => includesComposedSearchText(text, word))
  })
}
