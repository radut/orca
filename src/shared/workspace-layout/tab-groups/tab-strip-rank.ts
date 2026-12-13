import type { TabGroupLayoutNode } from './tab-types'

/** A workspace's tab strips: groups in any order, their split layout, and each tab's other ids. */
export type TabStripLayout = {
  groups: readonly { id: string; tabOrder: readonly string[] }[]
  layout: TabGroupLayoutNode | null | undefined
  /** Ids that name the same tab elsewhere (a terminal's entity id, a phone pane's parent tab). */
  aliasesOf?: (tabId: string) => readonly string[]
}

function layoutGroupIds(node: TabGroupLayoutNode | null | undefined, into: string[]): string[] {
  if (!node) {
    return into
  }
  if (node.type === 'leaf') {
    into.push(node.groupId)
    return into
  }
  layoutGroupIds(node.first, into)
  return layoutGroupIds(node.second, into)
}

/** Where each tab sits across the strips: split groups in layout order, then each group's tab order. */
export function rankTabsByStrip({
  groups,
  layout,
  aliasesOf
}: TabStripLayout): Map<string, number> {
  const ranks = new Map<string, number>()
  const byId = new Map(groups.map((group) => [group.id, group]))
  const groupIds = new Set([...layoutGroupIds(layout, []), ...groups.map((group) => group.id)])
  let next = 0
  for (const groupId of groupIds) {
    for (const tabId of byId.get(groupId)?.tabOrder ?? []) {
      if (ranks.has(tabId)) {
        continue
      }
      const rank = next++
      ranks.set(tabId, rank)
      for (const alias of aliasesOf?.(tabId) ?? []) {
        if (!ranks.has(alias)) {
          ranks.set(alias, rank)
        }
      }
    }
  }
  return ranks
}

/**
 * Orders items by their tab's place in the strips. Items sharing a tab, and items with no ranked
 * tab (which go last), keep their incoming order. Returns `items` itself when nothing moves.
 */
export function orderByTabStrip<T>(
  items: readonly T[],
  tabIdOf: (item: T) => string | undefined,
  ranks: ReadonlyMap<string, number>
): readonly T[] {
  if (ranks.size === 0) {
    return items
  }
  const rankOf = (item: T): number => {
    const tabId = tabIdOf(item)
    return (tabId === undefined ? undefined : ranks.get(tabId)) ?? Number.MAX_SAFE_INTEGER
  }
  const ordered = [...items].sort((a, b) => rankOf(a) - rankOf(b))
  return ordered.every((item, index) => item === items[index]) ? items : ordered
}

/** `order` with `tabId` moved to sit just before `beforeTabId` (null: last); null when nothing moves. */
export function moveTabInOrder(
  order: readonly string[],
  tabId: string,
  beforeTabId: string | null
): string[] | null {
  if (!order.includes(tabId) || tabId === beforeTabId) {
    return null
  }
  const rest = order.filter((id) => id !== tabId)
  const at = beforeTabId === null ? rest.length : rest.indexOf(beforeTabId)
  if (at === -1) {
    return null
  }
  const next = [...rest.slice(0, at), tabId, ...rest.slice(at)]
  return next.every((id, index) => id === order[index]) ? null : next
}
