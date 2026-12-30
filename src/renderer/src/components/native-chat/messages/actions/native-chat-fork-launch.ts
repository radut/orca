import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'

import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { startStructuredAgentLaunch } from '@/lib/agent-session/launch/structured-agent-session-launch'
import { captureStructuredLaunchSurfaceAddress } from '@/lib/agent-session/launch/structured-agent-session-launch-surface'
import type { StructuredLaunchSurfaceAddress } from '@/lib/agent-session/launch/structured-agent-session-launch-record'
import type { StructuredPromptDeliveryResult } from '@/lib/agent-session/launch/structured-agent-session-launch-callers'
import { noticeNativeChatForkSourceRuns } from '@/components/native-chat/messages/actions/native-chat-fork-source-runs-notice'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { StructuredAgentSessionCreateAbandonedError } from '@/lib/agent-session/launch/structured-agent-session-launch-errors'
import { StructuredAgentSessionLaunchCancelledError } from '@/lib/agent-session/launch/structured-agent-session-launch-recovery'
import {
  forkFailureDetail,
  reportNativeChatForkFailure,
  type NativeChatForkFailureShown
} from './native-chat-fork-failure'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import type { StructuredAgentSessionForkSource } from '../../../../../../shared/agent-session/lifecycle/operations/structured-agent-session-create'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { nameForkedStructuredChat } from '@/runtime/native-chat/naming/structured-chat-fork-name'
import {
  forgetNativeChatPendingFork,
  type NativeChatPendingForkMessage
} from './native-chat-fork-pending'
import {
  failNativeChatForkTab,
  openNativeChatForkTab,
  settleNativeChatForkTabReady,
  type NativeChatForkTabChat
} from './native-chat-fork-tab'

export type NativeChatForkRequest = {
  agent: TuiAgent
  worktreeId: string
  target: RuntimeClientTarget
  forkFrom: StructuredAgentSessionForkSource
  /** Client-only admission requirement; reacquired from the child after reload. */
  forkRequiresInheritedOriginal?: boolean
  surfaceAddress: StructuredLaunchSurfaceAddress
  /** Text left unsent in the fork's composer, as when forking from one of your own messages. */
  draft?: string
  /** Starts the same fork again from a failure's toast. */
  retry?: () => void
  /** Saved as the fork's own name once it exists. */
  name?: string
  /** What its tab shows until the chat exists. */
  pending?: { sourceLabel: string; messages: readonly NativeChatPendingForkMessage[] }
}

/** Right after the source chat's tab, in that tab's group; read at the click, before the tab can move. */
export function nativeChatForkSurfaceAddress(
  worktreeId: string,
  sourceTabId: string
): StructuredLaunchSurfaceAddress {
  const group = useAppStore
    .getState()
    .groupsByWorktree[worktreeId]?.find((entry) => entry.tabOrder.includes(sourceTabId))
  if (!group) {
    return captureStructuredLaunchSurfaceAddress(worktreeId)
  }
  return {
    worktreeId,
    targetGroupId: group.id,
    precedingTabIds: group.tabOrder.slice(0, group.tabOrder.indexOf(sourceTabId) + 1)
  }
}

function executionHostIdFor(target: RuntimeClientTarget): ExecutionHostId {
  return target.kind === 'local'
    ? LOCAL_EXECUTION_HOST_ID
    : toRuntimeExecutionHostId(target.environmentId)
}

/** A side chat (`/btw`) opens beside its source; its question, if any, is the fork's first message. */
export type NativeChatSideChatRequest = { question?: string }

/** Whether a side question reached the fork; `unconfirmed` may have. */
export type NativeChatSideQuestionDelivery = 'sent' | 'failed' | 'unconfirmed'

/** The chat a fork opened (or may have opened), and, for a side question, whether it went out. */
export type NativeChatForkOutcome = {
  /** The copy started, or may have; absent when it failed, so the Fork window keeps its choices. */
  started?: true
  chat?: { sessionId: string; executionHostId: ExecutionHostId }
  question?: NativeChatSideQuestionDelivery
}

/** Opens the fork in a new chat tab and says, once, why it didn't; the source chat is never touched.
 *  A side question stays the caller's until it goes out, so no composer gets a copy. */
export async function launchNativeChatFork(
  request: NativeChatForkRequest & { side?: NativeChatSideChatRequest }
): Promise<NativeChatForkOutcome> {
  const question = request.side?.question
  const opensTab = request.side === undefined
  const failed: NativeChatForkFailureShown = { id: undefined, retry: request.retry }
  let launch: ReturnType<typeof startStructuredAgentLaunch>
  try {
    launch = startStructuredAgentLaunch(request.worktreeId, request.agent, {
      requestId: createNonSecureContextUuid(),
      executionHostId: executionHostIdFor(request.target),
      forkFrom: request.forkFrom,
      forkRequiresInheritedOriginal: request.forkRequiresInheritedOriginal,
      // A fork's tab opens at the click below; a side chat is selected once it sits beside its source.
      activate: false,
      surfaceAddress: request.surfaceAddress,
      ...(question
        ? { prompt: question, promptKeptByCaller: true as const }
        : request.draft
          ? { prompt: request.draft, promptDelivery: 'draft' as const }
          : {})
    })
  } catch (error) {
    reportNativeChatForkFailure(request.agent, error, false, failed)
    return question ? { question: 'failed' } : {}
  }
  const chat: NativeChatForkTabChat = {
    worktreeId: request.worktreeId,
    sessionId: launch.sessionId,
    executionHostId: launch.executionHostId,
    agent: request.agent
  }
  const tabId = opensTab
    ? openNativeChatForkTab(chat, request.surfaceAddress, {
        sourceLabel: request.pending?.sourceLabel ?? structuredAgentLabel(request.agent),
        messages: request.pending?.messages ?? [],
        ...(request.name ? { name: request.name } : {})
      })
    : null
  // Without a tab to show it, a toast says the fork is on its way and becomes the failure if any.
  if (opensTab && tabId === null) {
    failed.id = toast.loading(
      translate('components.native-chat.fork.forking', 'Forking the {{agent}} chat…', {
        agent: structuredAgentLabel(request.agent)
      })
    )
  }
  const settle = (failure: { error: unknown } | null, unconfirmedAtFailure?: boolean): void => {
    if (!failure) {
      if (request.name) {
        void nameForkedStructuredChat(chat.executionHostId, chat.sessionId, request.name)
      }
      if (tabId !== null) {
        settleNativeChatForkTabReady(chat, request.name ?? structuredAgentLabel(request.agent))
      }
      return
    }
    if (forkStopped(failure.error)) {
      forgetNativeChatPendingFork(chat.sessionId)
      return
    }
    const unconfirmed = unconfirmedAtFailure ?? launch.isVisibilityUnknown()
    // Retry on the tab rechecks an unconfirmed fork under the same id, so it never makes a second one.
    const kept =
      tabId !== null &&
      failNativeChatForkTab(
        chat,
        forkFailureDetail(structuredAgentLabel(request.agent), failure.error),
        (again) =>
          void again.then(
            () => settle(null),
            (error: unknown) => settle({ error })
          )
      )
    if (!kept) {
      reportNativeChatForkFailure(request.agent, failure.error, unconfirmed, failed)
    }
  }
  const failure = await launch.launchResult.then(
    () => null,
    (error: unknown) => ({ error })
  )
  // Read at the failure: a reconnect during the question's wait can clear it for a copy that exists.
  const unconfirmed = failure !== null && launch.isVisibilityUnknown()
  // A question sent after create can still be refused once the chat exists.
  const delivery = launch.promptDeliveryResult
    ? await sideQuestionDelivery(launch.promptDeliveryResult)
    : undefined
  if (failed.id !== undefined && (!failure || forkStopped(failure.error))) {
    toast.dismiss(failed.id)
  }
  if (delivery === 'unconfirmed') {
    if (!failure && request.name) {
      void nameForkedStructuredChat(chat.executionHostId, chat.sessionId, request.name)
    }
    reportSideQuestion(request.agent, delivery)
    return { started: true, chat: forkChat(launch), question: delivery }
  }
  settle(failure, unconfirmed)
  if (failure && !forkStopped(failure.error)) {
    return {
      ...(unconfirmed ? { started: true, chat: forkChat(launch) } : {}),
      ...(delivery ? { question: delivery } : {})
    }
  }
  // The fork may have said so too, but it stays in the background.
  if (delivery === 'failed') {
    reportSideQuestion(request.agent, delivery)
  }
  if (!failure && !request.side) {
    void noticeNativeChatForkSourceRuns(request.target, request.forkFrom.sessionId)
  }
  return {
    ...(failure ? {} : { started: true, chat: forkChat(launch) }),
    ...(delivery ? { question: delivery } : {})
  }
}

/** Left on purpose: its tab closed, or its workspace went away. */
function forkStopped(error: unknown): boolean {
  return (
    error instanceof StructuredAgentSessionCreateAbandonedError ||
    error instanceof StructuredAgentSessionLaunchCancelledError
  )
}

function forkChat(launch: ReturnType<typeof startStructuredAgentLaunch>) {
  return { sessionId: launch.sessionId, executionHostId: launch.executionHostId }
}

function sideQuestionDelivery(
  result: Promise<StructuredPromptDeliveryResult>
): Promise<NativeChatSideQuestionDelivery> {
  return result.then(
    (outcome) =>
      outcome.delivered || outcome.inComposer || outcome.recipientOwned
        ? 'sent'
        : outcome.unconfirmed
          ? 'unconfirmed'
          : 'failed',
    () => 'failed'
  )
}

/** The source keeps the question either way; the fork it may be in waits in the background. */
function reportSideQuestion(agent: TuiAgent, delivery: 'failed' | 'unconfirmed'): void {
  const values = { agent: structuredAgentLabel(agent) }
  if (delivery === 'unconfirmed') {
    toast.error(
      translate(
        'components.native-chat.sideChat.questionUnconfirmed',
        "{{agent}} couldn't confirm the side chat got your question",
        values
      ),
      {
        description: translate(
          'components.native-chat.sideChat.questionUnconfirmedDetail',
          'Check the side chat before asking again. Your question is still in this chat.'
        )
      }
    )
    return
  }
  toast.error(
    translate(
      'components.native-chat.sideChat.questionNotSent',
      "{{agent}} didn't get your question",
      values
    ),
    {
      description: translate(
        'components.native-chat.sideChat.questionNotSentDetail',
        'Your question is still in this chat. Send /btw again to retry.'
      )
    }
  )
}
