import { defineFixture } from '../../../../component-fixtures/component-fixture'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { nativeChatMarkdown } from '../../../../../../shared/native-chat/transcript/export/native-chat-markdown-export'
import { NativeChatMarkdownExportMenuItems } from './NativeChatMarkdownExportMenuItems'

export const chatMenu = defineFixture({
  width: 320,
  render: () => (
    <div className="h-40 bg-background p-4">
      <DropdownMenu open modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" className="size-px opacity-0" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-56">
          <NativeChatMarkdownExportMenuItems
            subject={{ worktreeId: 'fixture-workspace', sessionId: 'fixture-session' }}
            menuKind="dropdown"
          />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
})

const sample = nativeChatMarkdown({
  title: 'Fix the flaky build',
  agentLabel: 'Claude Code',
  messages: [
    {
      id: 'u1',
      role: 'user',
      source: 'transcript',
      timestamp: Date.UTC(2026, 11, 11, 9, 30),
      blocks: [{ type: 'text', text: 'Why does the build fail on CI only?' }]
    },
    {
      id: 'a1',
      role: 'assistant',
      source: 'transcript',
      timestamp: Date.UTC(2026, 11, 11, 9, 31),
      model: 'claude-example-model',
      blocks: [
        { type: 'text', text: 'Let me run it the way CI does.' },
        { type: 'tool-call', name: 'Bash', input: { command: 'pnpm build --ci' }, callId: 'c1' },
        {
          type: 'tool-result',
          callId: 'c1',
          isError: true,
          output: 'error TS2307: Cannot find module "./generated"'
        },
        { type: 'image-ref', path: '/tmp/example-ci-log.png', alt: 'CI log' },
        {
          type: 'subagent',
          id: 's1',
          groupId: 'g1',
          label: 'codegen-check',
          state: 'completed',
          lastMessage: 'The generated folder is git-ignored and CI skips the codegen step.'
        },
        { type: 'text', text: 'CI skips codegen; adding it before the build fixes it.' }
      ]
    }
  ]
})

export const exportedMarkdown = defineFixture({
  width: 640,
  render: () => (
    <pre className="m-0 whitespace-pre-wrap bg-background p-4 font-mono text-xs text-foreground">
      {sample}
    </pre>
  )
})
