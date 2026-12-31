import type { AgentStatusIpcPayload } from '#shared/agent-status/contracts/agent-status-ipc-payload'
import { AGENT_STATUS_STALE_AFTER_MS } from '../../../../shared/agent-status/contracts/agent-status-freshness'
import { resolvePublishedPaneAgentIdentity } from '../../../../shared/agent-status/identity/published-pane-agent-identity'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import type { RuntimePtyWorktreeRecord } from '../../terminal/records/runtime-terminal-state-records'
import type { RuntimeWorktreeAgentSource } from './runtime-worktree-agent-source'

type IdentifiedPty = Pick<
  RuntimePtyWorktreeRecord,
  | 'ptyId'
  | 'worktreeId'
  | 'connectionId'
  | 'connected'
  | 'launchAgent'
  | 'launchCommandAgent'
  | 'foregroundAgent'
  | 'lastOutputAt'
  | 'launchEvidence'
>

/**
 * Live terminals whose agent the host can name (process, launch or title) but that never reported
 * a status, e.g. an agent left at its prompt across a restart. The desktop card lists these, so the
 * phone must too. With no status there is no evidence of work, so they publish as done (at its
 * prompt) with stale timestamps: consumers reading state alone never count them busy.
 */
export function collectIdentifiedTerminalAgentSources<P extends IdentifiedPty>(args: {
  ptys: Iterable<P>
  admitted: ReadonlyMap<string, RuntimeWorktreeAgentSource>
  paneKeyOf: (pty: P) => string | null | undefined
  titleOf: (pty: P) => string | null
  handleOf: (ptyId: string) => string | undefined
  now: number
}): RuntimeWorktreeAgentSource[] {
  const admittedPtyIds = new Set<string>()
  const admittedHandles = new Set<string>()
  // Hook rows with no PTY of their own still claim their tab for the agent they name.
  const ptylessAgentsByTab = new Set<string>()
  for (const source of args.admitted.values()) {
    if (source.ptyId) {
      admittedPtyIds.add(source.ptyId)
    }
    if (source.terminalHandle) {
      admittedHandles.add(source.terminalHandle)
    }
    const tabId = source.tabId ?? parsePaneKey(source.paneKey)?.tabId
    if (!source.ptyId && tabId && source.agentType) {
      ptylessAgentsByTab.add(`${tabId}\0${source.agentType}`)
    }
  }
  const staleAt = args.now - AGENT_STATUS_STALE_AFTER_MS - 1
  const sources: RuntimeWorktreeAgentSource[] = []
  for (const pty of args.ptys) {
    const paneKey = pty.connected ? args.paneKeyOf(pty) : null
    if (!paneKey || args.admitted.has(paneKey) || admittedPtyIds.has(pty.ptyId)) {
      continue
    }
    const terminalHandle = args.handleOf(pty.ptyId)
    if (terminalHandle && admittedHandles.has(terminalHandle)) {
      continue
    }
    const agent = resolvePublishedPaneAgentIdentity({
      // A launch the process has left names nothing that still runs there.
      launchAgent:
        pty.launchEvidence?.kind === 'gone' ? null : (pty.launchAgent ?? pty.launchCommandAgent),
      foregroundAgent: pty.foregroundAgent,
      title: args.titleOf(pty)
    })
    if (!agent) {
      continue
    }
    const tabId = parsePaneKey(paneKey)?.tabId
    if (tabId && ptylessAgentsByTab.has(`${tabId}\0${agent}`)) {
      continue
    }
    const at = Math.min(pty.lastOutputAt ?? staleAt, staleAt)
    // No hook row backs it: the status it reads from is this same identified-agent Done.
    const status: AgentStatusIpcPayload = {
      paneKey,
      ...(terminalHandle ? { terminalHandle } : {}),
      ...(tabId ? { tabId } : {}),
      worktreeId: pty.worktreeId,
      connectionId: pty.connectionId,
      state: 'done',
      agentType: agent,
      prompt: '',
      receivedAt: at,
      stateStartedAt: at
    }
    sources.push({
      paneKey,
      status,
      ptyId: pty.ptyId,
      ...(terminalHandle ? { terminalHandle } : {}),
      tabId,
      hasLivePty: true,
      worktreeId: pty.worktreeId,
      connectionId: pty.connectionId,
      state: 'done',
      agentType: agent,
      prompt: '',
      lastAssistantMessage: null,
      toolName: null,
      toolInput: null,
      interrupted: false,
      stateStartedAt: at,
      updatedAt: at
    })
  }
  return sources
}
