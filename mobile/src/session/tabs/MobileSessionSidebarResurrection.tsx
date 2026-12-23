import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'
import { Text } from 'react-native'
import { tuiAgentDisplayName } from '../../../../src/shared/agent-launch/catalog/tui-agent-display-names'
import { intlLocaleFor } from '../../i18n/ui-intl-locale'
import { useMobileTranslation, useMobileUiLocale } from '../../i18n/use-mobile-translation'
import { useThemedStyles } from '../../theme/themed-styles'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { mobileStructuredSessionStatusFeed } from '../native-chat/agent-session/mobile-structured-session-status-feed'
import {
  mobileNativeChatResurrectionNote,
  mobileNativeChatResurrectionReasonText
} from '../native-chat/status/mobile-native-chat-resurrection-copy'
import type { MobileSessionTabRow } from './mobile-session-tab-rows'
import { sidebarRowStylesSheet } from './MobileSessionSidebarRow'

/** The host client whose status feed says which chat tabs have a down agent. */
export const MobileSessionSidebarStatusClient = createContext<RpcClient | null>(null)

const noSubscription = (): (() => void) => () => {}
const noop = (): void => {}

/** Why a chat tab's agent is down and its next try; the open chat's error card has Resurrect now. */
export function SidebarRowResurrection({ tab }: { tab: MobileSessionTabRow['tab'] }) {
  const client = useContext(MobileSessionSidebarStatusClient)
  const styles = useThemedStyles(sidebarRowStylesSheet)
  const t = useMobileTranslation()
  const locale = intlLocaleFor(useMobileUiLocale())
  const sessionId = tab.type === 'agent-session' ? tab.sessionId : null
  const feed = client && sessionId ? mobileStructuredSessionStatusFeed(client) : null
  const subscribe = useCallback(
    (listener: () => void) => (feed ? feed.subscribe(listener) : noSubscription()),
    [feed]
  )
  const read = useCallback(
    () => (feed && sessionId ? feed.getSnapshot().get(sessionId)?.resurrection : undefined),
    [feed, sessionId]
  )
  const resurrection = useSyncExternalStore(subscribe, read, read)
  if (!resurrection || tab.type !== 'agent-session') {
    return null
  }
  const agent = tuiAgentDisplayName(tab.agent) ?? tab.agent
  const view = { rowId: null, resurrection, pending: false, result: null, resurrectNow: noop }
  return (
    <Text style={styles.detail} numberOfLines={2}>
      <Text style={styles.failed}>
        {mobileNativeChatResurrectionReasonText(t, resurrection.reason, agent)}
      </Text>{' '}
      {mobileNativeChatResurrectionNote(t, locale, view, agent)}
    </Text>
  )
}
