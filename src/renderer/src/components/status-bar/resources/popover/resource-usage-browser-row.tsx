import { Globe } from 'lucide-react'
import type { BrowserWorkspace } from '../../../../../../shared/browser/workspaces/browser-workspace-types'
import { MetricPair, RESOURCE_ROW_CLS, ResourceRowLead } from './resource-usage-metrics'

export function BrowserRow({
  browser,
  level
}: {
  browser: BrowserWorkspace
  level: number
}): React.JSX.Element {
  const label = browser.title?.trim() || browser.label?.trim() || browser.url
  return (
    <div className={RESOURCE_ROW_CLS} title={label}>
      <ResourceRowLead level={level} icon={<Globe className="size-3" aria-hidden />}>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{label}</span>
      </ResourceRowLead>
      <MetricPair cpu={null} memory={null} />
    </div>
  )
}
