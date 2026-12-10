import { useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import { useAccessRequests } from '@/lib/bot-access-requests'
import { useNow } from '@/lib/window-activity/use-now'
import {
  isLiveAccessRequest,
  readActivityInboxBots,
  subscribeToBotsAndSeen
} from '@/components/activity/inbox/activity-inbox'
import { useAllAgentPaneThreads } from '@/components/activity/threads/use-agent-pane-threads'
import { isAgentThreadWaitingOnYou } from './next-needs-you'

/** How many things wait on the owner across every host this window sees: what "Next that needs you" walks. */
export function useNeedsYouCount(): number {
  const { allThreads } = useAllAgentPaneThreads({ badgeOnly: true })
  const agents = useMemo(() => allThreads.filter(isAgentThreadWaitingOnYou).length, [allThreads])
  const botsEnabled = useAppStore(selectBotsEnabled)
  const items = useSyncExternalStore(subscribeToBotsAndSeen, () =>
    readActivityInboxBots(botsEnabled).reduce((sum, { count }) => sum + count, 0)
  )
  const requests = useAccessRequests()
  // Re-counted each minute too, so an expired request leaves the count.
  const now = useNow(60_000)
  const access = useMemo(
    () =>
      botsEnabled ? requests.filter((request) => isLiveAccessRequest(request, now)).length : 0,
    [botsEnabled, requests, now]
  )
  return agents + items + access
}
