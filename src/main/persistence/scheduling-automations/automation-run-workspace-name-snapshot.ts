import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import type { HostWorktreeTarget } from '../../../shared/worktree/host-qualified-identity'
import { parseWorkspaceKey } from '../../../shared/workspace/identity/workspace-scope'
import * as cm from './automation-context-migration'
import * as runTracker from '../loading-store/automation-state/automation-runs-change-tracker'
import type { AutomationRunOperations } from './automation-run-operations'

/** Stamps a workspace's current name on its runs, so history keeps it after the workspace goes. */
export function snapshotAutomationRunWorkspaceDisplayName(
  operations: AutomationRunOperations,
  target: HostWorktreeTarget,
  displayName: string
): number {
  const normalizedDisplayName = cm.normalizeAutomationRunWorkspaceDisplayName(displayName)
  if (!normalizedDisplayName) {
    return 0
  }
  // Folder UUIDs are globally unique even when the run's project host differs.
  const hostScoped = parseWorkspaceKey(target.id)?.type !== 'folder'
  const prev = operations.state.automationRuns
  const updatedRuns: AutomationRun[] = []
  const next = (prev ?? []).map((run) => {
    const same =
      run.workspaceId !== target.id ||
      (hostScoped && run.runContext && run.runContext.hostId !== target.hostId) ||
      run.workspaceDisplayName === normalizedDisplayName
    if (same) {
      return run
    }
    const nextRun = { ...run, workspaceDisplayName: normalizedDisplayName }
    updatedRuns.push(nextRun)
    return nextRun
  })
  operations.state.automationRuns = next
  operations.recordAutomationRunsDelta?.(
    runTracker.computeUpdatedRunsDelta(updatedRuns),
    prev,
    next
  )
  if (updatedRuns.length > 0) {
    operations.flush({ touchedAutomations: false })
  }
  return updatedRuns.length
}
