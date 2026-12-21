import { defineFixture } from '../../../component-fixtures/component-fixture'
import { NativeChatMarkdown } from './NativeChatMarkdown'

const REPLY = [
  'Updated the parser to keep blank lines.',
  '',
  '`★ Insight ─────────────────────────────────────`',
  '- The tokenizer now tracks line starts once.',
  '- Each block reuses the parse it already made.',
  '`─────────────────────────────────────────────────`',
  '',
  'Tests pass locally.'
].join('\n')

// Output-style insight rules read as a label, not inline-code pills (#37193).
export const insightDividers = defineFixture({
  width: 480,
  render: () => (
    <div className="native-chat-appearance bg-chat-canvas p-4 text-foreground">
      <NativeChatMarkdown content={REPLY} variant="document" className="text-sm" />
    </div>
  )
})
