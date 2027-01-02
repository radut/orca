// A native chat's open approval or question, answered from its inbox row with the chat's own card.
import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { NativeChatApprovalCard } from '../../native-chat/prompts/NativeChatApprovalCard'
import { NativeChatStructuredQuestionCard } from '../../native-chat/prompts/NativeChatStructuredQuestionCard'
import { sayNativeChatApprovalTranslated } from '@/i18n/native-chat-approval-localized-copy'
import { chatApprovalFromJournal } from '#shared/native-chat/input/native-chat-interactive-prompt'
import { agentSessionPromptQuestions } from '#shared/agent-session/requests/prompts/agent-session-question-answer'
import {
  isNewerApprovalSubject,
  isPlanApprovalSubject,
  isUrlApprovalSubject
} from '#shared/agent-session/requests/prompts/agent-session-approval-subject'
import type { StructuredPromptItem } from '#shared/agent-session/view/structured-agent-session-message-projection'
import type { RuntimeClientTarget } from '#shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentPaneThread } from '../threads/activity-thread-types'
import {
  useActivityInboxChatAddress,
  useActivityInboxChatPrompt,
  type ActivityInboxChatPrompt
} from './use-activity-inbox-chat-prompt'

const promptKeyOf = (item: StructuredPromptItem): string => `${item.itemId}:${item.revision}`

/** A plan, a sign-in page, a newer Orca's request or one with no choices reads only in its chat. */
function readsOnlyInChat(item: StructuredPromptItem): boolean {
  const { body } = item
  return (
    body.kind === 'approval' &&
    (body.options.length === 0 ||
      isPlanApprovalSubject(body.subject) ||
      isUrlApprovalSubject(body.subject) ||
      isNewerApprovalSubject(body.subject))
  )
}

/** Mounted only for a native chat's row that is blocked on you; a terminal agent keeps the plain row. */
export function ActivityInboxChatAnswer({
  thread,
  onOpenChat
}: {
  thread: AgentPaneThread
  onOpenChat: () => void
}): React.JSX.Element | null {
  const address = useActivityInboxChatAddress(thread)
  return address ? <ActivityInboxChatAnswerReader {...address} onOpenChat={onOpenChat} /> : null
}

function ActivityInboxChatAnswerReader({
  sessionId,
  target,
  onOpenChat
}: {
  sessionId: string
  target: RuntimeClientTarget
  onOpenChat: () => void
}): React.JSX.Element | null {
  const chat = useActivityInboxChatPrompt(sessionId, target)
  return <ActivityInboxChatAnswerView chat={chat} onOpenChat={onOpenChat} />
}

/** Each answer names the exact request it was drawn for; one answered, replaced or withdrawn elsewhere sends nothing. */
export function ActivityInboxChatAnswerView({
  chat,
  onOpenChat
}: {
  chat: ActivityInboxChatPrompt
  onOpenChat: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { prompt, ready } = chat
  const key = prompt ? promptKeyOf(prompt) : null
  const [seen, setSeen] = useState<string | null>(null)
  const [sent, setSent] = useState<string | null>(null)
  const [moved, setMoved] = useState<string | null>(null)
  // A request sent from here that came back not done: refused by the host, or never sent.
  const [refused, setRefused] = useState<string | null>(null)
  const [submittingOption, setSubmittingOption] = useState<string | undefined>()
  // Keys are strings, so this settles in one pass.
  if (ready && key !== seen) {
    setMoved(seen !== null && seen !== sent ? seen : null)
    setSeen(key)
  }
  if (!ready) {
    return null
  }
  const notice =
    refused !== null
      ? t(
          'activityInbox.answer.notSent',
          'Not sent: the request had moved on, or its chat could not take it. Open the chat to check.'
        )
      : moved === null
        ? null
        : prompt
          ? t(
              'activityInbox.answer.replaced',
              'The request changed. Check it again before you answer.'
            )
          : t(
              'activityInbox.answer.settledElsewhere',
              'Answered or withdrawn elsewhere. Nothing was sent from here.'
            )
  // Answers and cancels alike name the request they were drawn for, so neither reads as settled elsewhere.
  const send = (item: StructuredPromptItem, run: () => Promise<unknown>): void => {
    const sentKey = promptKeyOf(item)
    setSent(sentKey)
    setRefused(null)
    void run()
      .catch(() => null)
      .then((result) => {
        if (result === null) {
          setRefused(sentKey)
          setSent((current) => (current === sentKey ? null : current))
        }
      })
  }
  const respond = (item: StructuredPromptItem, response: Parameters<typeof chat.respond>[1]) =>
    send(item, () => chat.respond(item, response))
  const cancel = (item: StructuredPromptItem) => send(item, () => chat.cancel(item))
  return (
    <div
      data-activity-inbox-chat-answer=""
      // The list's letter shortcuts act on rows; inside a card, keys belong to the card.
      onKeyDown={(event) => event.stopPropagation()}
      className="flex flex-col gap-1 px-1.5 pb-1.5 [--chat-pane:transparent]"
    >
      {notice ? (
        <p role="status" className="px-1.5 text-xs text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {prompt === null ? null : readsOnlyInChat(prompt) ? (
        <div className="flex items-center gap-2 px-1.5">
          <span className="min-w-0 flex-1 text-xs text-muted-foreground">
            {t('activityInbox.answer.onlyInChat', 'This request can only be answered in its chat.')}
          </span>
          <Button size="xs" variant="outline" onClick={onOpenChat}>
            <MessageSquare />
            {t('activityInbox.answer.openChat', 'Open chat')}
          </Button>
        </div>
      ) : prompt.body.kind === 'approval' ? (
        <NativeChatApprovalCard
          key={key}
          approval={chatApprovalFromJournal(prompt.body, sayNativeChatApprovalTranslated)}
          onChoose={(optionId) => {
            setSubmittingOption(optionId)
            respond(prompt, { kind: 'option', optionId })
          }}
          onCancel={() => cancel(prompt)}
          isSubmitting={chat.holds(prompt)}
          submittingOption={submittingOption}
          placement="stacked"
        />
      ) : (
        <NativeChatStructuredQuestionCard
          key={key}
          questions={agentSessionPromptQuestions(prompt.body)}
          onAnswer={(response) => respond(prompt, response)}
          onCancel={() => cancel(prompt)}
          isSubmitting={chat.holds(prompt)}
        />
      )}
    </div>
  )
}
