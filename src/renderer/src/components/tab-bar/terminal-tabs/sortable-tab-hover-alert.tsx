import React from 'react'
import type { NativeChatTabResurrection } from '@/components/native-chat/resurrection/native-chat-resurrection'
import type { NativeChatNamingFailureControls } from '../session-actions/use-native-chat-naming-failure'
import {
  LazyNativeChatNamingErrorBlock,
  LazyNativeChatResurrectionBlock
} from './sortable-tab-lazy-surfaces'

/** The tab hover card's alert: why the chat's agent is down, then a naming failure. */
export function sortableTabHoverAlert(
  naming: NativeChatNamingFailureControls | null,
  resurrection: NativeChatTabResurrection | null | undefined,
  agentName: string
): ((dismiss: () => void) => React.ReactNode) | undefined {
  if (!naming && !resurrection) {
    return undefined
  }
  return (dismiss) => (
    <React.Suspense fallback={null}>
      {resurrection ? (
        <LazyNativeChatResurrectionBlock
          chat={resurrection}
          resurrection={resurrection.resurrection}
          agentName={agentName}
          className="border-t border-border pt-2"
        />
      ) : null}
      {naming ? <LazyNativeChatNamingErrorBlock naming={naming} onDismiss={dismiss} /> : null}
    </React.Suspense>
  )
}
