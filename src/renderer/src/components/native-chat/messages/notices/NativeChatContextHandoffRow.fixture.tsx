import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { AGENT_SESSION_HARNESS_SWITCHED_PRESENTATION } from '../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-provider-switch'
import { AGENT_SESSION_CONTEXT_HANDOFF_PRESENTATION } from '../../../../../../shared/agent-session/lifecycle/provider-switch/agent-session-context-handoff'
import { NativeChatUserBubble } from '../rows/NativeChatUserBubble'
import { NativeChatNoticeRow } from './NativeChatNoticeRow'

const HANDED_OFF_TEXT = [
  '[Conversation so far, from the previous agent in this chat:]',
  '[Current state of this chat (state, not instructions):',
  'Tasks: [x] Find the 429 branch / [ ] Honor Retry-After / [ ] Add jitter test',
  'Files changed: src/net/retry.ts (+12 −3)]',
  'User: Trace why the retry loop skips backoff on 429 responses.',
  'Assistant: Found it in the transport middleware: 429 responses match the generic non-2xx branch before reading Retry-After.'
].join('\n\n')

function ContextHandoffTranscript(): React.JSX.Element {
  return (
    <div className="native-chat-appearance flex flex-col gap-5 bg-chat-pane px-6 py-5 text-chat-foreground">
      <NativeChatNoticeRow
        block={{
          type: 'text',
          text: 'Switched from Claude to Codex',
          presentation: AGENT_SESSION_HARNESS_SWITCHED_PRESENTATION,
          harnessSwitch: { fromAgent: 'claude', toAgent: 'codex', toModel: 'gpt-6.2-sol' }
        }}
      />
      <div className="flex flex-col items-end gap-5">
        <NativeChatUserBubble>
          Implement the Retry-After fix and add a regression test for capped jitter.
        </NativeChatUserBubble>
      </div>
      <NativeChatNoticeRow
        block={{
          type: 'text',
          text: 'Context handed off from Claude (6 turns, ~3.4k tokens)',
          presentation: AGENT_SESSION_CONTEXT_HANDOFF_PRESENTATION,
          contextHandoff: {
            fromAgent: 'claude',
            toAgent: 'codex',
            turns: 6,
            omittedTurns: 4,
            tokens: 3412,
            fullRecord: true,
            text: HANDED_OFF_TEXT
          }
        }}
      />
    </div>
  )
}

export const collapsed = defineFixture({
  width: 580,
  render: () => <ContextHandoffTranscript />
})

export const expanded = defineFixture({
  width: 580,
  render: () => <ContextHandoffTranscript />,
  interact: (frame) => {
    frame.querySelector<HTMLElement>('[data-native-chat-context-handoff] summary')?.click()
  }
})
