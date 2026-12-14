import { Sparkles } from 'lucide-react'
import { TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'

/** The Cleanup tab: a count of tabless terminals to end, else a dot once a space scan has results. */
export function ResourceUsageCleanupTabTrigger({
  orphanCount,
  spaceScanReady
}: {
  orphanCount: number
  spaceScanReady: boolean
}) {
  const t = useTranslate()
  return (
    <TabsTrigger value="cleanup">
      <Sparkles aria-hidden="true" className="size-3" />
      {t('resourceManager.cleanup.tab', 'Cleanup')}
      {orphanCount > 0 ? (
        <span className="rounded-full bg-status-warning-background px-1.5 py-0.5 text-[10px] leading-none font-semibold text-status-warning-text tabular-nums">
          {orphanCount}
        </span>
      ) : spaceScanReady ? (
        <span className="size-1.5 rounded-full bg-theme-accent" aria-hidden />
      ) : null}
    </TabsTrigger>
  )
}
