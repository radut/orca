// Preserve published session.tabs row IDs so older clients retain keys and selections (wire rule 3).

import { agentSessionRowId } from '../../agent-session/view/structured-agent-session-host-tab-id'
import type { LayoutTab } from '../workspace-layout-model'

export { TERMINAL_ROW_SEPARATOR, terminalRowId } from '../stable-pane-id'
export const AGENT_SESSION_ROW_PREFIX = 'agent-session:'
export { agentSessionRowId }

export function publishedTabOrderId(tab: LayoutTab): string {
  return tab.kind === 'agent-session' ? agentSessionRowId(tab.entityId, tab.id) : tab.id
}
