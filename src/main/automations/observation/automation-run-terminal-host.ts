/** What the run observer needs from the runtime to read a run's terminal. */
export type AutomationRunTerminalHost = {
  getTerminalHandleForPaneKey(paneKey: string): string | null
  parts: {
    input: {
      waitForTerminal(
        handle: string,
        options?: { condition?: 'tui-idle'; timeoutMs?: number; signal?: AbortSignal }
      ): Promise<{ satisfied: boolean; blockedReason?: string }>
    }
    queries: {
      readTerminal(handle: string, opts?: { limit?: number }): Promise<{ tail: string[] }>
    }
  }
  /** False only once no window graph can hold the run's terminal; a reloading graph still can. */
  canOpenRunTerminals(): boolean
}
