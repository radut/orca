import { useMemo } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeChatSetupButton } from '../host-access/NativeChatSetupButton'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentJournalRenderItem } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  agentSessionDownRowId,
  type AgentSessionResurrection,
  type AgentSessionResurrectionReason
} from '../../../../../shared/agent-session/lifecycle/agent-session-resurrection'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  NativeChatResurrectionContext,
  useNativeChatResurrectNow,
  useNativeChatResurrectionView,
  useStructuredAgentSessionResurrection,
  type NativeChatResurrectionTarget
} from './native-chat-resurrection'

type Translate = ReturnType<typeof useTranslate>

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function nativeChatResurrectionReasonText(
  t: Translate,
  reason: AgentSessionResurrectionReason,
  agent: string
): string {
  switch (reason) {
    case 'exited':
      return t(
        'components.native-chat.resurrection.reasonExited',
        '{{agent}} stopped unexpectedly.',
        {
          agent
        }
      )
    case 'startStopped':
      return t(
        'components.native-chat.resurrection.reasonStartStopped',
        '{{agent}} took too long to start, so Orca stopped it.',
        { agent }
      )
    case 'startFailed':
      return t(
        'components.native-chat.resurrection.reasonStartFailed',
        "{{agent}} couldn't start.",
        {
          agent
        }
      )
  }
}

function scheduleText(t: Translate, resurrection: AgentSessionResurrection): string[] {
  const lines: string[] = []
  if (resurrection.lastTryAt !== undefined) {
    lines.push(
      t('components.native-chat.resurrection.lastTry', 'Last try: {{time}}', {
        time: clock(resurrection.lastTryAt)
      })
    )
  }
  lines.push(
    resurrection.trying
      ? t('components.native-chat.resurrection.trying', 'Trying to bring it back now…')
      : resurrection.nextTryAt !== undefined
        ? t('components.native-chat.resurrection.nextTry', 'Next automatic try: {{time}}', {
            time: clock(resurrection.nextTryAt)
          })
        : t('components.native-chat.resurrection.noAutomaticTry', 'No automatic try is scheduled.')
  )
  return lines
}

/** Why the chat's agent is down, its last and next try, and Resurrect now. */
export function NativeChatResurrectionBlock({
  chat,
  resurrection,
  agentName,
  showReason = true,
  className
}: {
  chat: NativeChatResurrectionTarget
  resurrection: AgentSessionResurrection | undefined
  agentName: string
  /** The error card already says why. */
  showReason?: boolean
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const { pending, result, resurrectNow } = useNativeChatResurrectNow(chat)
  if (!resurrection && result === null) {
    return null
  }
  const busy = pending || resurrection?.trying === true
  return (
    <div className={cn('space-y-1 text-xs', className)} data-native-chat-resurrection="">
      {resurrection && showReason ? (
        <p className="font-medium text-destructive">
          {nativeChatResurrectionReasonText(t, resurrection.reason, agentName)}
        </p>
      ) : null}
      {resurrection
        ? scheduleText(t, resurrection).map((line) => (
            <p key={line} className="text-muted-foreground">
              {line}
            </p>
          ))
        : null}
      {result ? (
        <p role="status" className={result === 'ok' ? 'text-muted-foreground' : 'text-destructive'}>
          {result === 'ok'
            ? t('components.native-chat.resurrection.resultOk', '{{agent}} is running again.', {
                agent: agentName
              })
            : t(
                'components.native-chat.resurrection.resultFailed',
                "{{agent}} still couldn't start.",
                { agent: agentName }
              )}
        </p>
      ) : null}
      {resurrection ? (
        <div className="pt-1">
          <Button type="button" variant="outline" size="xs" disabled={busy} onClick={resurrectNow}>
            <RefreshCw className={busy ? 'animate-spin' : undefined} aria-hidden />
            {t('components.native-chat.resurrection.resurrectNow', 'Resurrect now')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** Lets the chat's error row show the block; the newest down row only. */
export function NativeChatResurrectionProvider({
  chat: { sessionId, target },
  agentName,
  journalItems,
  children
}: {
  chat: { sessionId: string; target: RuntimeClientTarget }
  agentName: string
  journalItems: readonly AgentJournalRenderItem[]
  children: React.ReactNode
}): React.JSX.Element {
  const resurrection = useStructuredAgentSessionResurrection(sessionId, target)
  // Kept while the row is newest, so a try's result stays shown after the agent is back.
  const downRowId = useMemo(() => agentSessionDownRowId(journalItems), [journalItems])
  const view = useMemo(
    () => ({ sessionId, target, agentName, resurrection, downRowId }),
    [sessionId, target, agentName, resurrection, downRowId]
  )
  return (
    <NativeChatResurrectionContext.Provider value={view}>
      {children}
    </NativeChatResurrectionContext.Provider>
  )
}

export function NativeChatResurrectionRowSlot({
  rowId
}: {
  rowId: string | undefined
}): React.JSX.Element | null {
  const view = useNativeChatResurrectionView()
  if (!view || rowId === undefined || view.downRowId !== rowId) {
    return null
  }
  return (
    <NativeChatResurrectionBlock
      chat={view}
      resurrection={view.resurrection}
      agentName={view.agentName}
      showReason={false}
    />
  )
}

/** A failure row's actions: its setup fix, then Resurrect now on the row that says the agent is down. */
export function NativeChatFailureRowActions({
  failureKind,
  rowId
}: {
  failureKind: string | undefined
  rowId: string | undefined
}): React.JSX.Element {
  return (
    <>
      <NativeChatSetupButton failureKind={failureKind} rowId={rowId} />
      <NativeChatResurrectionRowSlot rowId={rowId} />
    </>
  )
}
