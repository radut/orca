import type { AgentPaneRestartRefusal } from './restart-agent-pane-types'
import type { PaneRestarts, PaneRestartsDeps } from '../pane-restarts-contract'
import { isTuiAgent } from '#shared/agent-launch/catalog/tui-agent-config'
import {
  isResumableTuiAgent,
  normalizeAgentProviderSession,
  type AgentProviderSessionMetadata
} from '#shared/agent-session/lifecycle/agent-session-resume'
import { getAiVaultAgentProviderSession } from '#shared/ai-vault/resume/ai-vault-resume-startup'
import { isAiVaultAgent } from '#shared/ai-vault/contracts/ai-vault-types'
import { pickPaneAgentRestartSession } from '#shared/native-chat/agent-presence/pane-agent-restart-session'
import type { RuntimePtyWorktreeRecord } from '../../terminal/records/runtime-terminal-state-records'
import {
  paneHoldsRestartTerminal,
  type PaneAgentRestartRefusal,
  type PaneAgentRestartRequest,
  type PaneAgentRestartResult
} from '#shared/native-chat/agent-presence/pane-agent-restart-contract'

export const HOST_RESTART_REFUSALS: Record<AgentPaneRestartRefusal, PaneAgentRestartRefusal> = {
  not_local: 'pane_unavailable',
  viewer_cannot_follow: 'pane_unavailable',
  saved_layout_differs: 'pane_unavailable',
  no_resume_command: 'no_launch_command',
  wrong_successor: 'pane_unavailable',
  stale_pane: 'pane_unavailable',
  worker_unavailable: 'pane_unavailable',
  restart_unavailable: 'pane_unavailable',
  restart_in_progress: 'held_elsewhere',
  resume_in_progress: 'held_elsewhere',
  shared_session: 'held_elsewhere',
  turn_started: 'held_elsewhere',
  superseded: 'held_elsewhere',
  resume_conflict: 'held_elsewhere',
  busy: 'held_elsewhere',
  unsent_input: 'held_elsewhere',
  preflight_failed: 'failed',
  history_unavailable: 'failed',
  foreground_unverified: 'failed',
  timeout: 'failed',
  resume_save_failed: 'failed',
  account_preparation_failed: 'failed',
  stop_failed: 'failed',
  create_failed: 'failed'
}

/** A paired client's Resume or Start new session, run by the host itself when no window of its own
 *  holds the pane: a serve host has none, and a desktop restarts only panes it has mounted. */
export class PaneAgentRestartForClient {
  constructor(
    private readonly deps: Pick<
      PaneRestartsDeps,
      'records' | 'agents' | 'sessions' | 'chatAgentWatchdog'
    >,
    private readonly restartInPlace: PaneRestarts['restartAgentPaneInPlace']
  ) {}

  async restartPaneAgentOnHost(
    handle: string,
    request: Omit<PaneAgentRestartRequest, 'paneKey'>
  ): Promise<PaneAgentRestartResult> {
    const { agent } = request
    if (!isTuiAgent(agent)) {
      return { ok: false, reason: 'no_launch_command' }
    }
    const pty = this.deps.records.getLivePtyForHandle(handle)?.pty
    const target = {
      ptyId: pty?.ptyId ?? null,
      live: Boolean(pty?.connected),
      restartPending: false
    }
    if (!paneHoldsRestartTerminal(request.expectedTerminal, target)) {
      return { ok: false, reason: 'failed' }
    }
    if (!pty?.connected) {
      return { ok: false, reason: 'pane_unavailable' }
    }
    let providerSession: AgentProviderSessionMetadata | null = null
    if (request.mode === 'resume') {
      if (await this.isPaneAgentSuspended(pty.ptyId)) {
        return { ok: false, reason: 'suspended' }
      }
      providerSession = isResumableTuiAgent(agent)
        ? this.paneAgentRestartSession(pty, agent, request)
        : null
      if (!providerSession) {
        return { ok: false, reason: 'no_resume' }
      }
    }
    // The recipe saved with the selected session wins; else a fresh terminal (after an Orca restart), or one
    // another agent launched, holds no recipe for this agent: the saved one keeps the model and flags.
    const ownRecipe = pty.launchConfig && (!pty.launchAgent || pty.launchAgent === agent)
    const launchConfig =
      request.mode === 'resume' && request.launchConfig
        ? request.launchConfig
        : ownRecipe
          ? undefined
          : request.launchConfig
    const sessionId = providerSession?.id ?? null
    const readRefusal = () => this.deps.chatAgentWatchdog().hostPaneRestartRefusal(pty, sessionId)
    let refusal = await readRefusal()
    const stop: { refused: PaneAgentRestartRefusal | null } = { refused: null }
    const result = await this.restartInPlace(
      pty.ptyId,
      { agent, providerSession, keepLaunchModel: true, ...(launchConfig ? { launchConfig } : {}) },
      // Read again last before the stop: an agent started after the first read is recorded and refused.
      async () => {
        refusal = await readRefusal()
        stop.refused = refusal()
        return !stop.refused
      },
      () => {
        stop.refused = refusal()
        return !stop.refused
      }
    )
    if (result.ok) {
      return { ok: true }
    }
    return { ok: false, reason: stop.refused ?? HOST_RESTART_REFUSALS[result.reason] }
  }

  /** A Ctrl+Z'd agent still holds its session until `fg`: a Resume would run it twice. */
  private isPaneAgentSuspended(ptyId: string): Promise<boolean> {
    return this.deps.chatAgentWatchdog().isPaneAgentSuspended(ptyId)
  }

  /** The named conversation, keeping the transcript path the pane's own rows recorded for it. */
  paneAgentRestartSession(
    pty: RuntimePtyWorktreeRecord,
    agent: string,
    request: Pick<PaneAgentRestartRequest, 'sessionId' | 'transcriptPath'>
  ): AgentProviderSessionMetadata | null {
    const paneKey = this.deps.records.paneOfPty(pty).paneKey
    const rows = paneKey
      ? this.deps.agents.getAgentStatusRowsForPane(paneKey).filter((row) => row.agentType === agent)
      : []
    const saved = paneKey
      ? this.deps.sessions.getWorkspaceSessionForWorktree(pty.worktreeId)
          ?.sleepingAgentSessionsByPaneKey?.[paneKey]
      : undefined
    const candidates = [
      ...rows.map((row) => normalizeAgentProviderSession(row.providerSession)),
      saved?.agent === agent ? normalizeAgentProviderSession(saved.providerSession) : null
    ]
    const named =
      request.sessionId && isAiVaultAgent(agent)
        ? getAiVaultAgentProviderSession({
            agent,
            sessionId: request.sessionId,
            ...(request.transcriptPath ? { filePath: request.transcriptPath } : {})
          })
        : null
    return pickPaneAgentRestartSession(candidates, request.sessionId, named)
  }
}
