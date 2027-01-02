import { CircleHelp } from 'lucide-react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { StructuredPromptItem } from '#shared/agent-session/view/structured-agent-session-message-projection'
import { ActivityInboxRow } from './ActivityInboxRow'
import { ActivityInboxChatAnswerView } from './ActivityInboxChatAnswer'
import type { ActivityInboxChatPrompt } from './use-activity-inbox-chat-prompt'

const pending = {
  state: 'pending',
  selectedOptionId: null,
  resolvedAt: null,
  resolvedBy: null
} as const

const bash: StructuredPromptItem = {
  itemId: 'approval-1',
  revision: 0,
  sequence: 1,
  observedAt: 1,
  body: {
    kind: 'approval',
    title: 'Allow Bash?',
    toolName: 'Bash',
    description: 'Run the unit tests for the parser',
    detail: '{"command":"pnpm test src/parser.test.ts","timeout":90000}',
    options: [
      { id: 'allow', label: 'Allow' },
      { id: 'allowForSession', label: 'Allow for this session' },
      { id: 'deny', label: 'Deny', intent: 'reject_once' }
    ],
    resolution: pending
  }
}

const question: StructuredPromptItem = {
  itemId: 'question-1',
  revision: 0,
  sequence: 2,
  observedAt: 1,
  body: {
    kind: 'question',
    question: 'Which layout should ship?',
    options: [
      { id: 'compact', label: 'Compact' },
      { id: 'roomy', label: 'Roomy' }
    ],
    resolution: pending
  }
}

const plan: StructuredPromptItem = {
  itemId: 'plan-1',
  revision: 0,
  sequence: 3,
  observedAt: 1,
  body: {
    kind: 'approval',
    title: 'Review proposed plan',
    detail: null,
    subject: { kind: 'plan', text: '## Plan\n\n1. Read the parser.\n2. Fix the bug.' },
    options: [
      { id: 'approve', label: 'Approve' },
      { id: 'refine', label: 'Refine plan' }
    ],
    resolution: pending
  }
}

const chatWith = (prompt: StructuredPromptItem | null): ActivityInboxChatPrompt => ({
  ready: true,
  prompt,
  respond: async () => null,
  holds: () => false,
  cancel: async () => null
})

const ASKED_AT = Date.parse('2026-01-01T12:00:00Z')

function Row({ title, prompt }: { title: string; prompt: StructuredPromptItem | null }) {
  return (
    <ActivityInboxRow
      rowKey={title}
      avatar={<CircleHelp className="size-4 text-muted-foreground" />}
      title={title}
      timestamp={ASKED_AT}
      line="Waiting for your answer"
      contextIcon={<span className="size-2 rounded-full bg-agent-question-text" />}
      context="Permission · parser-fix"
      selected={false}
      footer={<ActivityInboxChatAnswerView chat={chatWith(prompt)} onOpenChat={() => {}} />}
      onOpen={() => {}}
    />
  )
}

function Inbox({ children }: { children: React.ReactNode }) {
  return (
    <div role="list" className="bg-sidebar p-2">
      {children}
    </div>
  )
}

export const approval = defineFixture({
  width: 340,
  render: () => (
    <Inbox>
      <Row title="Fix the parser" prompt={bash} />
    </Inbox>
  )
})

export const questionRow = defineFixture({
  width: 340,
  render: () => (
    <Inbox>
      <Row title="Pick a layout" prompt={question} />
    </Inbox>
  )
})

export const onlyInChat = defineFixture({
  width: 340,
  render: () => (
    <Inbox>
      <Row title="Plan the parser fix" prompt={plan} />
    </Inbox>
  )
})
