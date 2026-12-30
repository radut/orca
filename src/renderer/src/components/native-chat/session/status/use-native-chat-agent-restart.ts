import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { canResumePaneAgent, restartPaneAgent } from '@/lib/agent-session/resume/pane-agent-restart'
import type {
  PaneAgentRestartMode,
  PaneAgentRestartRefusal
} from '../../../../../../shared/native-chat/agent-presence/pane-agent-restart-contract'
import type { SleepingAgentLaunchConfig } from '../../../../../../shared/agent-session/lifecycle/agent-session-resume'

// Why: past this the agent never reported back; the notice keeps its buttons for another try.
const AGENT_RESTART_SETTLE_MS = 60_000
/** Each pane's newest restart attempt, outliving the chat's remounts: only it may launch or report back. */
const newestAttemptByPane = new Map<string, number>()
let lastAttempt = 0

function startRestartAttempt(paneKey: string): () => boolean {
  const attempt = ++lastAttempt
  newestAttemptByPane.set(paneKey, attempt)
  return () => newestAttemptByPane.get(paneKey) === attempt
}

/** A history prompt an open attempt queued: `lost` once its reply was lost, `detached` once its chat unmounted. */
type HeldPrompt = { undo: () => void; lost?: true; detached?: true }
// Per pane: the history prompt of the newest attempt whose outcome is still open; one prompt waits at most.
const heldPromptByPaneKey = new Map<string, HeldPrompt>()

function dropHeldPrompt(paneKey: string): void {
  const held = heldPromptByPaneKey.get(paneKey)
  heldPromptByPaneKey.delete(paneKey)
  held?.undo()
}

/** A restart's refusal, or Restart with history finding no history to carry. */
export type NativeChatAgentRestartFailure = PaneAgentRestartRefusal | 'history_unavailable'

/** Runs first, as part of the restart: answers what to commit if the restart still goes ahead (returning its undo
 *  for a refused restart), or null to fail it (history unavailable) without starting anything. */
export type NativeChatAgentRestartPrepare = () => Promise<(() => (() => void) | void) | null>

export type NativeChatAgentRestartPhase =
  | { kind: 'idle' }
  /** `sessionId` is set when a running agent is replaced: done once the chat shows that session. */
  | ({ kind: 'restarting'; mode: PaneAgentRestartMode } & Partial<NativeChatAgentRestartTarget>)
  /** A named resume keeps the conversation it targeted, so a retry asks for it again. */
  | ({
      kind: 'failed'
      mode: PaneAgentRestartMode
      reason: NativeChatAgentRestartFailure
    } & Partial<NativeChatAgentRestartTarget>)

/** The conversation a named resume asked for, with the transcript some agents need to find it. */
type NativeChatAgentRestartTarget = { sessionId: string; transcriptPath: string | null }

export type NativeChatAgentRestart = {
  phase: NativeChatAgentRestartPhase
  canResume: boolean
  /** `prepare` runs first, as part of this restart; see its type. */
  restart: (mode: PaneAgentRestartMode, prepare?: NativeChatAgentRestartPrepare) => void
}

/** Resume or start the pane's agent again in place; settles when the chat sees it running. */
export function useNativeChatAgentRestart(args: {
  paneKey: string
  agent: string
  /** The conversation to bring back: the exited one, or the one a restart left behind. */
  sessionId: string | null
  transcriptPath: string | null
  /** The host's saved recipe for `sessionId`, when the pane no longer knows how it was launched. */
  launchConfig?: SleepingAgentLaunchConfig
  /** The conversation the chat shows now. */
  shownSessionId: string | null
  /** The chat sees no running agent. */
  exited: boolean
  /** The conversation is back; any note about the session it replaced is stale. */
  onRestored: () => void
}): NativeChatAgentRestart {
  const {
    paneKey,
    agent,
    sessionId,
    transcriptPath,
    launchConfig,
    shownSessionId,
    exited,
    onRestored
  } = args
  const [phase, setPhase] = useState<NativeChatAgentRestartPhase>({ kind: 'idle' })
  const exitedRef = useRef(exited)
  useLayoutEffect(() => {
    exitedRef.current = exited
  }, [exited])
  // A new exit starts without the last one's failure; a restart in flight rides through its own stop.
  const [seenExited, setSeenExited] = useState(exited)
  if (seenExited !== exited) {
    setSeenExited(exited)
    if (phase.kind === 'failed') {
      setPhase({ kind: 'idle' })
    }
  }
  const settled =
    phase.kind === 'restarting' &&
    !exited &&
    (phase.sessionId === undefined || phase.sessionId === shownSessionId)
  // Both setters belong to this component's own hooks, so they may run during render.
  if (settled) {
    setPhase({ kind: 'idle' })
    if (phase.sessionId !== undefined) {
      onRestored()
    }
  }
  const canResume = useMemo(
    () => canResumePaneAgent({ paneKey, agent, sessionId, transcriptPath }),
    [paneKey, agent, sessionId, transcriptPath]
  )
  const restart = useCallback(
    (mode: PaneAgentRestartMode, prepare?: NativeChatAgentRestartPrepare) => {
      // Why: the exit of the agent a resume replaced can move `sessionId` to that stopped one.
      const retried = phase.kind === 'failed' && mode === 'resume' ? phase.sessionId : undefined
      const target = retried ?? sessionId
      // A failed named resume keeps its own transcript path for the retry.
      const targetPath =
        retried && retried !== sessionId
          ? (phase.kind === 'failed' && phase.transcriptPath) || null
          : transcriptPath
      // A newer restart (or Start fresh while the history loads), even from a remounted chat, takes over; this one
      // then commits nothing.
      const current = startRestartAttempt(paneKey)
      // A new attempt replaces the last one's history prompt, so the agent that comes back gets one.
      dropHeldPrompt(paneKey)
      // A named resume waits for its own session, exited or not; a fresh start takes any new one.
      setPhase(
        mode === 'resume' && target
          ? { kind: 'restarting', mode, sessionId: target, transcriptPath: targetPath }
          : { kind: 'restarting', mode }
      )
      let undo: (() => void) | void = undefined
      void (prepare ? prepare().catch(() => null) : Promise.resolve(() => {}))
        .then((commit) => {
          if (!current()) {
            return null
          }
          if (!commit) {
            // Only while still restarting: the agent may have come back another way meanwhile.
            setPhase((now) =>
              now.kind === 'restarting'
                ? { kind: 'failed', mode, reason: 'history_unavailable' }
                : now
            )
            return null
          }
          undo = commit()
          if (undo) {
            heldPromptByPaneKey.set(paneKey, { undo })
          }
          return restartPaneAgent({
            paneKey,
            mode,
            agent,
            sessionId: target,
            transcriptPath: targetPath,
            ...(launchConfig && target === sessionId ? { launchConfig } : {})
          })
        })
        .then((result) => {
          // Only the newest request may report back.
          // A refused restart takes back what it queued; the prompt would reach whichever agent comes next.
          // Only while it still owns the prompt: removal is by text, so a newer attempt's identical one would go.
          if (result && !result.ok && undo && heldPromptByPaneKey.get(paneKey)?.undo === undo) {
            dropHeldPrompt(paneKey)
          }
          if (result && !result.ok && current()) {
            setPhase({
              kind: 'failed',
              mode,
              reason: result.reason,
              ...(mode === 'resume' && target
                ? { sessionId: target, transcriptPath: targetPath }
                : {})
            })
          }
        })
        // A lost reply may still have restarted the agent: the prompt stays and the settle wait decides, unless the
        // chat is gone and no wait is left to.
        .catch(() => {
          const held = heldPromptByPaneKey.get(paneKey)
          if (held && held.undo === undo) {
            if (held.detached) {
              dropHeldPrompt(paneKey)
            } else {
              held.lost = true
            }
          }
        })
    },
    [paneKey, agent, sessionId, transcriptPath, launchConfig, phase]
  )
  useEffect(() => {
    if (phase.kind !== 'restarting') {
      return
    }
    const settle = setTimeout(() => {
      if (!exitedRef.current) {
        // An agent runs, though the chat does not show the session a resume named: nothing is left to restart.
        setPhase({ kind: 'idle' })
        return
      }
      // Its prompt must not wait for whichever agent comes next.
      dropHeldPrompt(paneKey)
      setPhase({
        kind: 'failed',
        mode: phase.mode,
        reason: 'failed',
        ...(phase.sessionId
          ? { sessionId: phase.sessionId, transcriptPath: phase.transcriptPath ?? null }
          : {})
      })
    }, AGENT_RESTART_SETTLE_MS)
    return () => clearTimeout(settle)
  }, [phase, paneKey])
  const phaseRef = useRef(phase)
  useLayoutEffect(() => {
    phaseRef.current = phase
  }, [phase])
  // Unmounting ends the settle wait: a restart whose reply was lost, and that the chat never saw come back, drops
  // its prompt; one the host accepted, or still answering, keeps it. Layout, so the phase read is this pane's.
  useLayoutEffect(
    () => () => {
      // A restart still preparing its history commits nothing: no prompt is queued and no restart is sent.
      newestAttemptByPane.delete(paneKey)
      const held = heldPromptByPaneKey.get(paneKey)
      if (held?.lost && phaseRef.current.kind === 'restarting') {
        dropHeldPrompt(paneKey)
      } else if (held) {
        held.detached = true
      }
    },
    [paneKey]
  )
  return useMemo(() => ({ phase, canResume, restart }), [phase, canResume, restart])
}
