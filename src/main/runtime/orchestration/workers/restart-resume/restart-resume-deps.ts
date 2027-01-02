// What a restart resume needs from the runtime: reopening, binding and asking a worker to go on.

import type { WorkerAccountGrantRefValue } from '../../../../../shared/orchestration/worker-accounts/worker-account-grant'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { RuntimeTerminalPromptSubmitHold } from '../../../../../shared/terminal/runtime/runtime-terminal-send-contract'
import type { OrchestrationDb } from '../../db/orchestration-db'
import type { WorkerResumeSession } from '../../db/dispatch-context/worker-follow-up-lineage'

/** The home's answer to a held restart, and how to release its hold once acted on. */
export type HomeAnswer = { verdict: 'go' | 'superseded'; settle: () => void }

export type TerminalWorkerRestartResumeDeps = {
  getDb: () => OrchestrationDb | null
  resumeWorkOnRestart: () => boolean
  /** Resumes the conversation in a new terminal of the workspace; null when it cannot. */
  reopen: (
    worktreeId: string,
    session: WorkerResumeSession,
    mutationId: string,
    dispatchId?: string,
    switchTo?: WorkerAccountGrantRefValue
  ) => Promise<{ handle: string } | null>
  /** Starts the pane again in its conversation, never as a shell or a fresh agent; false when it is gone. */
  startPane: (worktreeId: string, paneKey: string, session: WorkerResumeSession) => Promise<boolean>
  /** Ends the agent in this terminal and resolves once it is gone; false when it would not end. */
  stopAgent?: (handle: string) => Promise<boolean>
  terminalAuthority: (
    handle: string
  ) => { paneKey: string; processIncarnation: string; hostScope?: string } | null
  handleForPane: (paneKey: string) => string | null
  /** What this pane's live agent runs, as far as its hooks have said. */
  paneConversation: (paneKey: string, sessionId: string) => 'own' | 'other' | 'unknown'
  /** The conversations this pane's live agent reported. */
  paneSessions: (paneKey: string) => readonly string[]
  /** Resolves once the resumed agent's composer takes input; false when it never does. */
  waitForAgentReady: (handle: string, agent: TuiAgent) => Promise<boolean>
  /** False when the agent provably did not start the turn, 'unobserved' when nothing shows either
   *  way; the hold when Orca left it unsubmitted. */
  sendPrompt: (
    handle: string,
    prompt: string,
    operationId: string
  ) => Promise<boolean | 'unobserved' | { withheldFor: RuntimeTerminalPromptSubmitHold }>
  /** The continue prompt waits unsent behind a dialog or typing: its coordinator is told once. */
  reportContinueWithheld: (
    dispatchId: string,
    handle: string,
    hold: RuntimeTerminalPromptSubmitHold
  ) => Promise<void>
  /** A terminal this resume opened for a Dispatch that settled meanwhile; nobody owns its agent. */
  closeTerminal: (handle: string) => Promise<unknown>
  /** Decides again a rest the worker's report was held back for; no wait outlives its lost terminal. */
  decideHeldRest: (dispatchId: string) => void
  /** The resumed worker is up but could not be asked to continue: its coordinator hears it rests. */
  reportResting: (paneKey: string) => Promise<void>
  /** A resume now waits on a person: the restart offer is read again where it is shown. */
  offersChanged: () => void
  setTimer: (run: () => void, delayMs: number) => { cancel: () => void }
  /** For work another Orca placed here: waits for that Orca's go before resuming; null when this
   *  host's own work resumes at once. */
  homeAnswer?: (dispatchId: string) => Promise<HomeAnswer> | null
}
