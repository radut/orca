import { CircleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { NativeChatUserBubble } from '../rows/NativeChatUserBubble'
import { useNativeChatPendingFork, type NativeChatPendingFork } from './native-chat-fork-pending'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import type { NativeChatStructuredViewProps } from '../../native-chat-view-types'
import type { StructuredAgentSessionLaunchLifecycle } from '@/lib/agent-session/launch/structured-agent-session-launch-registry'

/** A fork's tab shows what it copies until its chat starts; any other chat shows `children`. */
export function NativeChatForkOpening({
  pane,
  lifecycle,
  children
}: {
  pane: Pick<NativeChatStructuredViewProps, 'sessionId' | 'tabId' | 'agent'>
  lifecycle: StructuredAgentSessionLaunchLifecycle | null
  children: React.ReactNode
}): React.ReactNode {
  const fork = useNativeChatPendingFork(pane.sessionId)
  const opening =
    lifecycle === 'pending' || lifecycle === 'failed' || lifecycle === 'visibility-unknown'
  if (!fork || !opening) {
    return children
  }
  return (
    <NativeChatForkPendingPanel
      fork={fork}
      // An unconfirmed fork shows why once its launch gave up on it.
      failed={lifecycle === 'failed' || (lifecycle === 'visibility-unknown' && !!fork.failure)}
      agentLabel={structuredAgentLabel(pane.agent)}
      tabId={pane.tabId}
    />
  )
}

/** A fork's tab until its chat exists: its name, its source, what it copies and where it is. */
function NativeChatForkPendingPanel({
  fork,
  failed,
  agentLabel,
  tabId
}: {
  fork: NativeChatPendingFork
  failed: boolean
  agentLabel: string
  tabId: string
}): React.JSX.Element {
  const t = useTranslate()
  const failure = failed
    ? (fork.failure ??
      t('components.native-chat.fork.failedDetail', 'Your chat is unchanged. Try again.'))
    : null
  const source = fork.sourceLabel || agentLabel
  return (
    <div
      className="scrollbar-sleek flex h-full min-h-0 flex-col-reverse overflow-y-auto px-6 py-5"
      data-native-chat-fork-pending="true"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h2 className="text-base font-medium text-chat-foreground-strong">
            {fork.name ??
              t('components.native-chat.fork.pendingTitle', 'Fork of {{chat}}', { chat: source })}
          </h2>
          <p className="text-sm text-chat-hint">
            {t('components.native-chat.fork.forkingFrom', 'Forking from {{chat}}', {
              chat: source
            })}
          </p>
        </header>
        {fork.messages.length > 0 ? (
          <ol
            className="flex flex-col gap-3 opacity-70"
            aria-label={t(
              'components.native-chat.fork.copiedMessages',
              'Messages this fork copies'
            )}
          >
            {fork.messages.map((message) => (
              <li key={message.id} className={message.mine ? 'flex justify-end' : 'flex'}>
                {message.mine ? (
                  <NativeChatUserBubble className="line-clamp-6 whitespace-pre-wrap">
                    {message.text}
                  </NativeChatUserBubble>
                ) : (
                  <p className="line-clamp-6 min-w-0 whitespace-pre-wrap text-sm text-chat-foreground">
                    {message.text}
                  </p>
                )}
              </li>
            ))}
          </ol>
        ) : null}
        {failure !== null ? (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-3"
          >
            <div className="flex items-start gap-2 text-sm text-chat-foreground-strong">
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
              <div className="flex min-w-0 flex-col gap-1">
                <span className="font-medium">
                  {t('components.native-chat.fork.failed', "{{agent}} couldn't fork this chat", {
                    agent: agentLabel
                  })}
                </span>
                <span className="text-chat-hint">{failure}</span>
              </div>
            </div>
            <div className="flex gap-2">
              {fork.retry ? (
                <Button type="button" size="sm" onClick={fork.retry}>
                  {t('components.native-chat.fork.retry', 'Retry')}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => useAppStore.getState().closeUnifiedTab(tabId)}
              >
                {t('components.native-chat.fork.close', 'Close')}
              </Button>
            </div>
          </div>
        ) : (
          <div role="status" className="flex items-center gap-2 text-sm text-chat-hint">
            <LoadingSpinner className="size-4" />
            {t(
              'components.native-chat.fork.stepStarting',
              'Copying the chat and starting {{agent}}…',
              {
                agent: agentLabel
              }
            )}
          </div>
        )}
      </div>
    </div>
  )
}
