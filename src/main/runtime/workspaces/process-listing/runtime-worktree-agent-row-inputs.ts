import { RuntimeStructuredChatServices } from '../../agent-session/installation/runtime-structured-chat-services'
import type { RuntimeWorktreeAgentSource } from './runtime-worktree-agent-source'
import type { collectRuntimeWorktreeAgentSources } from './runtime-worktree-agent-sources'

/** What `worktree.ps` adds to the hook-reported agent rows: agents only a terminal title names,
 *  and each workspace's tab order for sorting its rows. */
export abstract class RuntimeWorktreeAgentRowInputs extends RuntimeStructuredChatServices {
  protected async worktreeAgentRowInputs(
    hookArgs: Omit<Parameters<typeof collectRuntimeWorktreeAgentSources>[0], 'screenMayHoldDialog'>
  ): Promise<{
    rowSources: Map<string, RuntimeWorktreeAgentSource>
    tabRanksOf: (worktreeId: string) => ReadonlyMap<string, number>
  }> {
    const [
      { collectRuntimeWorktreeAgentSources },
      { getLatestPtyTitle },
      { collectIdentifiedTerminalAgentSources },
      { rankSnapshotTabs }
    ] = await Promise.all([
      import('./runtime-worktree-agent-sources'),
      import('./runtime-worktree-status-projection'),
      import('./runtime-worktree-identified-agent-sources'),
      import('./runtime-worktree-agent-tab-order')
    ])
    const hookSources = collectRuntimeWorktreeAgentSources({
      ...hookArgs,
      screenMayHoldDialog: (ptyId) => this.restoredAgentDialogs.mayStand(ptyId)
    })
    const rowSources = new Map(hookSources)
    for (const source of collectIdentifiedTerminalAgentSources({
      ptys: this.ptysById.values(),
      admitted: hookSources,
      paneKeyOf: (pty) => this.paneOfPty(pty).paneKey,
      titleOf: (pty) => getLatestPtyTitle(this.terminalTitles.ptyDisplayRecord(pty)),
      handleOf: (ptyId) => this.getExistingTerminalHandlesForPtyId(ptyId)[0],
      now: Date.now()
    })) {
      rowSources.set(source.paneKey, source)
    }
    const tabRanksOf = (worktreeId: string): ReadonlyMap<string, number> =>
      rankSnapshotTabs(this.mobileSessionTabsByWorktree.get(worktreeId))
    return { rowSources, tabRanksOf }
  }
}
