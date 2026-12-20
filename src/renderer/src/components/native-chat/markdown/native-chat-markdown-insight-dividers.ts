import type { Nodes, PhrasingContent, Root } from 'mdast'

// Claude Code's explanatory/learning output styles frame insights with terminal-width
// inline-code rules, each alone on its line: `★ Insight ───` above the body and `───` below it.
const INSIGHT_OPENER = /^(★\s*Insight)\s*─+$/u
const INSIGHT_CLOSER = /^─{3,}$/u

type InsightState = { open: boolean }

function endsLine(node: PhrasingContent | undefined): boolean {
  return (
    node === undefined ||
    node.type === 'break' ||
    (node.type === 'text' && /\n[^\S\n]*$/u.test(node.value))
  )
}

function startsLine(node: PhrasingContent | undefined): boolean {
  return (
    node === undefined ||
    node.type === 'break' ||
    (node.type === 'text' && /^[^\S\n]*(\n|$)/u.test(node.value))
  )
}

function withoutTrailingBreak(children: PhrasingContent[]): void {
  const last = children.at(-1)
  if (last?.type === 'text') {
    last.value = last.value.replace(/\s+$/u, '')
    if (last.value === '') {
      children.pop()
    }
  } else if (last?.type === 'break') {
    children.pop()
  }
}

function rewritePhrasing(children: PhrasingContent[], state: InsightState): PhrasingContent[] {
  const next: PhrasingContent[] = []
  children.forEach((child, index) => {
    const code = child.type === 'inlineCode' ? child.value.trim() : null
    const ownLine = endsLine(children[index - 1]) && startsLine(children[index + 1])
    const opener = code !== null && index === 0 && ownLine ? INSIGHT_OPENER.exec(code) : null
    if (opener) {
      state.open = true
      next.push({
        type: 'strong',
        children: [{ type: 'text', value: opener[1]!, position: child.position }],
        position: child.position
      })
    } else if (state.open && ownLine && code !== null && INSIGHT_CLOSER.test(code)) {
      // A closer right after a list item continues it lazily; dropping it ends the list cleanly.
      state.open = false
      withoutTrailingBreak(next)
    } else {
      next.push(child)
    }
  })
  return next
}

function rewrite(node: Nodes, state: InsightState): void {
  if (node.type === 'paragraph') {
    node.children = rewritePhrasing(node.children, state)
    return
  }
  if (!('children' in node)) {
    return
  }
  for (const child of node.children) {
    rewrite(child, state)
  }
  if (node.type === 'root' || node.type === 'listItem' || node.type === 'blockquote') {
    node.children = node.children.filter(
      (child) => child.type !== 'paragraph' || child.children.length > 0
    )
  }
}

/** Draws an output style's `★ Insight` rules as a bold label and drops the closing rule, instead
 *  of two long inline-code pills with the closer nested under the last bullet. */
export function remarkNativeChatInsightDividers(): (tree: Root) => void {
  return (tree) => rewrite(tree, { open: false })
}
