import { signalPosixPtyProcessGroups } from '../../pty/process-retirement/posix-pty-process-groups'

/** Pausing must reach the agent, not only its shell: every group of the PTY stops and resumes together,
 *  in order, so a resume sent right after a pause never lands before it. False for any other signal. */
export function createPtyPauseSignals(
  rootPid: number,
  ownsRoot: () => boolean
): (sig: string, fallback: () => void) => boolean {
  let queue: Promise<void> = Promise.resolve()
  return (sig, fallback) => {
    if (sig !== 'SIGSTOP' && sig !== 'SIGCONT') {
      return false
    }
    queue = queue
      .then(() => signalPosixPtyProcessGroups(rootPid, sig, fallback, { ownsRoot }))
      .catch(() => {})
    return true
  }
}
