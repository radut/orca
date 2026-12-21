import type {
  LocalLogTailChangedPayload,
  LocalLogTailReadArgs,
  LocalLogTailReadResult,
  LocalLogTailWatchArgs
} from '../../../shared/file-content/local-log-tail-types'

/** Tailing a local log file the renderer shows live. */
export type LocalLogTailApi = {
  readLocalLogTail: (args: LocalLogTailReadArgs) => Promise<LocalLogTailReadResult>
  startLocalLogTail: (args: LocalLogTailWatchArgs) => Promise<void>
  stopLocalLogTail: (args: { subscriptionId: string }) => Promise<void>
  onLocalLogTailChanged: (callback: (payload: LocalLogTailChangedPayload) => void) => () => void
}
