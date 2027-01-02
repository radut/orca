/** Stamps the shell-foreground publish after a command finishes with that command's 133;D facts. */
export function createShellReturnStamp() {
  // The 133;D code of the command that handed the foreground back; only the next publish carries it.
  let finishedExitCode: number | null = null
  // Counts 133;D reports, so a shell return identical to an earlier one still reads as new.
  let finishedCount = 0
  // A later shell command's code is not the agent's: only a command the agent ran in may report one.
  let ranAgent = true
  return {
    commandStarted(agentExpected: boolean): void {
      ranAgent = agentExpected
    },
    noteCommandFinished(exitCode: number | null): void {
      finishedExitCode = ranAgent ? exitCode : null
      finishedCount += 1
    },
    stamp<T extends { shellForeground?: boolean; agent?: unknown }>(
      entry: T
    ): T & { exitCode?: number; shellReturn?: number } {
      ranAgent ||= entry.agent != null
      const exitCode = entry.shellForeground ? finishedExitCode : null
      finishedExitCode = null
      return {
        ...entry,
        ...(exitCode === null ? {} : { exitCode }),
        ...(entry.shellForeground ? { shellReturn: finishedCount } : {})
      }
    }
  }
}
