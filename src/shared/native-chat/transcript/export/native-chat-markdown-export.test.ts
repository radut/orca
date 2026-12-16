import { describe, expect, it } from 'vitest'
import type { NativeChatMessage } from '../../native-chat-types'
import { nativeChatMarkdown } from './native-chat-markdown-export'

function message(
  id: string,
  role: NativeChatMessage['role'],
  blocks: NativeChatMessage['blocks'],
  extra: Partial<NativeChatMessage> = {}
): NativeChatMessage {
  return { id, role, blocks, timestamp: null, source: 'transcript', ...extra }
}

describe('nativeChatMarkdown', () => {
  it('renders the header, turns, paired tool calls, images and subagent replies', () => {
    const longOutput = Array.from({ length: 42 }, (_, index) => `line ${index + 1}`).join('\n')
    const markdown = nativeChatMarkdown({
      title: 'Fix the build',
      agentLabel: 'Claude Code',
      messages: [
        message('u1', 'user', [{ type: 'text', text: 'Why does `pnpm build` fail?' }], {
          timestamp: Date.UTC(2026, 0, 2, 3, 4, 5)
        }),
        message(
          'a1',
          'assistant',
          [
            { type: 'text', text: 'Checking.' },
            { type: 'tool-call', name: 'Bash', input: { command: 'pnpm build' }, callId: 'c1' },
            { type: 'tool-call', name: 'Read', input: { file_path: '/repo/a<b>.ts' }, callId: 'c2' }
          ],
          { model: 'claude-test-1' }
        ),
        message('t1', 'tool', [
          { type: 'tool-result', output: 'not found', isError: true, callId: 'c2' },
          { type: 'tool-result', output: longOutput, callId: 'c1' }
        ]),
        message('a2', 'assistant', [
          { type: 'image-ref', path: '/tmp/shot one.png', alt: 'screen [1]' },
          {
            type: 'subagent',
            id: 's1',
            groupId: 'g1',
            label: 'reviewer',
            state: 'completed',
            lastMessage: 'Looks fine.\nShip it.'
          }
        ]),
        message('a3', 'assistant', [{ type: 'text', text: 'Partial:\n````ts\nfoo(' }]),
        message('u2', 'user', [{ type: 'text', text: 'Stop.' }])
      ]
    })
    expect(markdown).toBe(`# Fix the build

- **Agent:** Claude Code
- **Model:** claude-test-1
- **Date:** 2026-01-02T03:04:05.000Z

## User

Why does \`pnpm build\` fail?

## Assistant

Checking.

<details>
<summary><code>Bash</code> pnpm build (done)</summary>

\`\`\`
${longOutput.split('\n').slice(0, 40).join('\n')}
… 2 more lines
\`\`\`

</details>

<details>
<summary><code>Read</code> /repo/a&lt;b&gt;.ts (failed)</summary>

\`\`\`
not found
\`\`\`

</details>

![screen \\[1\\]](</tmp/shot one.png>)

> **Ran subagent reviewer**
>
> Looks fine.
> Ship it.

Partial:
\`\`\`\`ts
foo(
\`\`\`\`

## User

Stop.
`)
  })
})
