import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { Label } from '../ui/label'
import { SearchableSetting } from '../settings/section-layout/SearchableSetting'
import { Switch } from '@/components/ui/switch'
import { getFleetExperimentalSearchEntry } from './fleet-experimental-search'

export function FleetExperimentalSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getFleetExperimentalSearchEntry()
  const enabled = settings.experimentalFleetDashboard === true
  return (
    <SearchableSetting
      title={entry.title}
      description={entry.description}
      keywords={entry.keywords}
      className="flex items-start justify-between gap-4 py-3"
      id="fleet-dashboard"
    >
      <div className="min-w-0 shrink space-y-0.5">
        <Label>{entry.title}</Label>
        <p className="text-xs text-muted-foreground">{entry.description}</p>
      </div>
      <Switch
        checked={enabled}
        aria-label={t('fleet.settings.toggleLabel', 'Toggle the Fleet page')}
        onCheckedChange={() => updateSettings({ experimentalFleetDashboard: !enabled })}
      />
    </SearchableSetting>
  )
}
