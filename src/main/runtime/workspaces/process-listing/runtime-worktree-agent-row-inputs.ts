import type { PaneAgents } from '../../agent-session/status/pane-agents-contract'
import type { SessionTabLists } from '../../session-tabs/publication/session-tab-lists-contract'
import type { TerminalRecords } from '../../terminal/records/terminal-records-contract'
import type { RuntimeWorktreeAgentSource } from './runtime-worktree-agent-source'
import type { collectRuntimeWorktreeAgentSources } from './runtime-worktree-agent-sources'

type RowInputDeps = {
  records: Pick<
    TerminalRecords,
    'ptysById' | 'paneOfPty' | 'terminalTitles' | 'getExistingTerminalHandlesForPtyId'
  >
  agents: Pick<PaneAgents, 'restoredAgentDialogs'>
  tabs: Pick<SessionTabLists, 'mobileSessionTabsByWorktree'>
}

/** What `worktree.ps` adds to the hook-reported agent rows: agents only a terminal title names,
 *  and each workspace's tab order for sorting its rows. */
export async function worktreeAgentRowInputs(
  { records, agents, tabs }: RowInputDeps,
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
    screenMayHoldDialog: (ptyId) => agents.restoredAgentDialogs.mayStand(ptyId)
  })
  const rowSources = new Map(hookSources)
  for (const source of collectIdentifiedTerminalAgentSources({
    ptys: records.ptysById.values(),
    admitted: hookSources,
    paneKeyOf: (pty) => records.paneOfPty(pty).paneKey,
    titleOf: (pty) => getLatestPtyTitle(records.terminalTitles.ptyDisplayRecord(pty)),
    handleOf: (ptyId) => records.getExistingTerminalHandlesForPtyId(ptyId)[0],
    now: Date.now()
  })) {
    rowSources.set(source.paneKey, source)
  }
  const tabRanksOf = (worktreeId: string): ReadonlyMap<string, number> =>
    rankSnapshotTabs(tabs.mobileSessionTabsByWorktree.get(worktreeId))
  return { rowSources, tabRanksOf }
}
