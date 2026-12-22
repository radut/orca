// The tree as rows on screen: expansion, the status filter, and where the cursor may go.
import type { TuiStatus } from '../render/tui-theme'
import type { TuiNode, TuiTree } from './tui-tree'

export type TuiFilter = 'all' | TuiStatus

export const FILTER_ORDER: readonly TuiFilter[] = ['all', 'waiting', 'working', 'done', 'idle']

export type TuiRow = {
  key: string
  depth: number
  node: TuiNode
  expandable: boolean
  expanded: boolean
}

/** Projects start open and workspaces closed; a user toggle overrides either. */
export function isExpanded(node: TuiNode, overrides: ReadonlyMap<string, boolean>): boolean {
  return overrides.get(node.key) ?? node.kind === 'project'
}

function subtreeMatches(
  tree: TuiTree,
  key: string,
  filter: TuiFilter,
  memo: Map<string, boolean>
): boolean {
  const known = memo.get(key)
  if (known !== undefined) {
    return known
  }
  const node = tree.nodes.get(key)
  const own = node !== undefined && node.kind !== 'project' && node.status === filter
  const result =
    own || (tree.children.get(key) ?? []).some((child) => subtreeMatches(tree, child, filter, memo))
  memo.set(key, result)
  return result
}

export function visibleRows(
  tree: TuiTree,
  overrides: ReadonlyMap<string, boolean>,
  filter: TuiFilter
): TuiRow[] {
  const rows: TuiRow[] = []
  const memo = new Map<string, boolean>()
  const walk = (parentKey: string, depth: number) => {
    for (const key of tree.children.get(parentKey) ?? []) {
      const node = tree.nodes.get(key)
      if (!node || (filter !== 'all' && !subtreeMatches(tree, key, filter, memo))) {
        continue
      }
      const expandable = (tree.children.get(key)?.length ?? 0) > 0
      // A filter opens what it matched, so the matches are on screen.
      const expanded = expandable && (filter !== 'all' || isExpanded(node, overrides))
      rows.push({ key, depth, node, expandable, expanded })
      if (expanded) {
        walk(key, depth + 1)
      }
    }
  }
  walk('', 0)
  return rows
}

/** Ancestors of `key`, nearest first. */
export function ancestorsOf(tree: TuiTree, key: string): string[] {
  const chain: string[] = []
  let current = tree.parent.get(key)
  while (current) {
    chain.push(current)
    current = tree.parent.get(current)
  }
  return chain
}

/** The next node after `fromKey`, in tree order and wrapping, that waits for the user. */
export function nextWaitingKey(tree: TuiTree, fromKey: string | null): string | null {
  const order: string[] = []
  const walk = (parentKey: string) => {
    for (const key of tree.children.get(parentKey) ?? []) {
      order.push(key)
      walk(key)
    }
  }
  walk('')
  const leaves = order.filter((key) => {
    const node = tree.nodes.get(key)
    return node && (node.kind === 'terminal' || node.kind === 'chat') && node.status === 'waiting'
  })
  // A workspace that waits with no listed terminal (a sleeping one) still counts.
  const waiting =
    leaves.length > 0
      ? leaves
      : order.filter((key) => {
          const node = tree.nodes.get(key)
          return node?.kind === 'workspace' && node.status === 'waiting'
        })
  if (waiting.length === 0) {
    return null
  }
  const start = fromKey ? order.indexOf(fromKey) : -1
  return waiting.find((key) => order.indexOf(key) > start) ?? waiting[0] ?? null
}
