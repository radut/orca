import {
  filterByNameSearch,
  prepareNameSearchQuery
} from '../../../src/shared/palette-match/name-search-match'

/** Keeps a bot's workspace lines whose names match the search the way the desktop palette does. */
export function botLineNameFilter(
  search: string
): <Line extends { row: { displayName: string } }>(lines: Line[]) => Line[] {
  const query = prepareNameSearchQuery(search)
  return (lines) =>
    query ? filterByNameSearch(lines, query, (line) => [line.row.displayName]) : lines
}
