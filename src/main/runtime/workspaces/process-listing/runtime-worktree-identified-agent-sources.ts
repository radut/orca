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
 * phone must too. Their timestamps sit past the staleness window: with no status there is no
 * evidence of work, so clients draw them "No recent update" and they never raise workspace status.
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
  for (const source of args.admitted.values()) {
    if (source.ptyId) {
      admittedPtyIds.add(source.ptyId)
    }
  }
  const staleAt = args.now - AGENT_STATUS_STALE_AFTER_MS - 1
  const sources: RuntimeWorktreeAgentSource[] = []
  for (const pty of args.ptys) {
    const paneKey = pty.connected ? args.paneKeyOf(pty) : null
    if (!paneKey || args.admitted.has(paneKey) || admittedPtyIds.has(pty.ptyId)) {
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
    const at = Math.min(pty.lastOutputAt ?? staleAt, staleAt)
    const terminalHandle = args.handleOf(pty.ptyId)
    sources.push({
      paneKey,
      ptyId: pty.ptyId,
      ...(terminalHandle ? { terminalHandle } : {}),
      tabId: parsePaneKey(paneKey)?.tabId,
      hasLivePty: true,
      worktreeId: pty.worktreeId,
      connectionId: pty.connectionId,
      state: 'working',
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
