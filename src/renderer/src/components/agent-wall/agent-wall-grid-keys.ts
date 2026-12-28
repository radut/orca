const TILE_SELECTOR = '[data-agent-wall-tile]'

/** Columns in a CSS grid of tiles: how many share the first tile's row. */
function columnCount(tiles: readonly HTMLElement[]): number {
  const top = tiles[0]?.offsetTop
  let columns = 0
  while (columns < tiles.length && tiles[columns].offsetTop === top) {
    columns += 1
  }
  return Math.max(1, columns)
}

/** Arrow/Home/End focus movement over the wall's tiles; returns the tile id focused, or null. */
export function moveAgentWallFocus(grid: HTMLElement, event: React.KeyboardEvent): string | null {
  const tiles = Array.from(grid.querySelectorAll<HTMLElement>(TILE_SELECTOR))
  const active = document.activeElement
  const current = active instanceof HTMLElement ? tiles.indexOf(active) : -1
  if (current === -1 || event.altKey || event.ctrlKey || event.metaKey) {
    return null
  }
  const columns = columnCount(tiles)
  const target = (() => {
    switch (event.key) {
      case 'ArrowRight':
        return current + 1
      case 'ArrowLeft':
        return current - 1
      case 'ArrowDown':
        return current + columns
      case 'ArrowUp':
        return current - columns
      case 'Home':
        return 0
      case 'End':
        return tiles.length - 1
      default:
        return null
    }
  })()
  if (target === null) {
    return null
  }
  event.preventDefault()
  // Up from the top row or down past the last stays put rather than jumping sideways.
  if (target < 0 || target >= tiles.length) {
    return null
  }
  const tile = tiles[target]
  tile.focus()
  tile.scrollIntoView({ block: 'nearest' })
  return tile.getAttribute('data-agent-wall-tile')
}
