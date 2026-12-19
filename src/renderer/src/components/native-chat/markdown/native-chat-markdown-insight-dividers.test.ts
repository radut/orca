import { describe, expect, it } from 'vitest'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import type { Root } from 'mdast'
import { remarkNativeChatInsightDividers } from './native-chat-markdown-insight-dividers'

function parse(markdown: string): Root {
  const processor = unified().use(remarkParse).use(remarkNativeChatInsightDividers)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: remark-parse yields an mdast Root.
  return processor.runSync(processor.parse(markdown)) as Root
}

describe('remarkNativeChatInsightDividers', () => {
  it('labels the opener and ends the list at the closing rule', () => {
    const tree = parse(
      ['`★ Insight ─────`', '- First point.', '- Last point.', '`─────────`'].join('\n')
    )
    expect(JSON.stringify(tree)).not.toContain('inlineCode')
    const [label, list] = tree.children
    expect(label).toMatchObject({
      type: 'paragraph',
      children: [{ type: 'strong', children: [{ type: 'text', value: '★ Insight' }] }]
    })
    expect(list).toMatchObject({
      type: 'list',
      children: [
        { children: [{ children: [{ type: 'text', value: 'First point.' }] }] },
        { children: [{ children: [{ type: 'text', value: 'Last point.' }] }] }
      ]
    })
  })

  it('leaves rule-like inline code in ordinary prose alone', () => {
    const tree = parse(
      'Separate sections with `───` lines; the style prints `★ Insight` blocks.\n\n`───`'
    )
    const codes = JSON.stringify(tree).match(/"inlineCode"/g) ?? []
    expect(codes).toHaveLength(3)
    expect(JSON.stringify(tree)).not.toContain('"strong"')
  })

  it('leaves the rules literal inside a code fence', () => {
    const tree = parse(['```', '`★ Insight ───`', '```'].join('\n'))
    expect(tree.children[0]).toMatchObject({ type: 'code', value: '`★ Insight ───`' })
  })
})
