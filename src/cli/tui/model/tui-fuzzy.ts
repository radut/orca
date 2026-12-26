// Subsequence matching for the jump dialog: word starts and runs score higher, gaps lower.
import type { TuiNode, TuiTree } from './tui-tree'
import { cleanBranch } from '../render/tui-text-sanitize'

export type FuzzyMatch = { score: number; positions: number[] }

export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return { score: 0, positions: [] }
  }
  const haystack = text.toLowerCase()
  const positions: number[] = []
  let score = 0
  let from = 0
  let previous = -2
  for (const char of needle) {
    if (char === ' ') {
      continue
    }
    const index = haystack.indexOf(char, from)
    if (index === -1) {
      return null
    }
    const atWordStart = index === 0 || /[\s/\-_.:›[(]/.test(haystack[index - 1] ?? '')
    score +=
      1 + (index === previous + 1 ? 4 : 0) + (atWordStart ? 3 : 0) - Math.min(3, (index - from) / 8)
    positions.push(index)
    previous = index
    from = index + 1
  }
  return { score: score - haystack.length / 100, positions }
}

export type JumpCandidate = { key: string; text: string; node: TuiNode }

/** Every workspace, terminal and chat, named with where it lives so equal names tell apart. */
export function jumpCandidates(tree: TuiTree): JumpCandidate[] {
  const candidates: JumpCandidate[] = []
  for (const node of tree.nodes.values()) {
    if (node.kind === 'project') {
      continue
    }
    if (node.kind === 'workspace') {
      const project = tree.nodes.get(node.projectKey)?.label ?? ''
      const branch = node.worktree.branch ? ` [${cleanBranch(node.worktree.branch)}]` : ''
      candidates.push({ key: node.key, text: `${node.label}${branch} · ${project}`, node })
      continue
    }
    const workspace = tree.nodes.get(node.workspaceKey)
    const kind = node.kind === 'chat' ? 'chat' : 'terminal'
    candidates.push({
      key: node.key,
      text: `${node.label} (${kind}) · ${workspace?.label ?? ''}`,
      node
    })
  }
  return candidates
}

export function rankCandidates(candidates: JumpCandidate[], query: string, limit: number) {
  const ranked: (JumpCandidate & FuzzyMatch)[] = []
  for (const candidate of candidates) {
    const match = fuzzyMatch(query, candidate.text)
    if (match) {
      ranked.push({ ...candidate, ...match })
    }
  }
  ranked.sort((a, b) => b.score - a.score || a.text.localeCompare(b.text))
  return ranked.slice(0, limit)
}
