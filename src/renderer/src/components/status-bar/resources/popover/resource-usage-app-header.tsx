import type { AppMemory } from '../../../../../../shared/diagnostics/process-stats-types'
import { AppSection } from './resource-usage-metrics'
import { ResourceAppLeakHint } from './resource-usage-app-leak-hint'

/** Orca's own memory atop the Resources tab, with a hint when it outgrows the agents it runs. */
export function ResourceUsageAppHeader({
  app,
  collapsed,
  onToggle,
  localAgentMemory
}: {
  app: AppMemory
  collapsed: boolean
  onToggle: () => void
  localAgentMemory: number
}) {
  return (
    <div className="shrink-0 border-b border-border p-1">
      <AppSection app={app} isCollapsed={collapsed} onToggle={onToggle} />
      <ResourceAppLeakHint appMemory={app.memory} localAgentMemory={localAgentMemory} />
    </div>
  )
}
