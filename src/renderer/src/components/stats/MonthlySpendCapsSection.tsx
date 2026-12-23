import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  MONTHLY_SPEND_CAP_PROVIDERS,
  monthlySpendCapFor,
  type MonthlySpendCapProvider,
  type MonthlySpendCaps
} from '../../../../shared/agent-usage/display/monthly-spend-cap'
import {
  NumberField,
  SettingsSubsectionHeader
} from '../settings/form-controls/SettingsFormControls'

/** Optional per-provider monthly caps on estimated API-key spend; Orca warns and never blocks. */
export function MonthlySpendCapsSection(): React.JSX.Element {
  const t = useTranslate()
  const caps = useAppStoreKey('settings', (settings) => settings?.monthlySpendCapsUsd)
  const providerNames: Record<MonthlySpendCapProvider, string> = {
    claude: t('auto.components.stats.StatsPane.85457c02fe', 'Claude'),
    codex: t('auto.components.stats.StatsPane.7d26110cea', 'Codex'),
    'opencode-go': t('auto.components.stats.StatsPane.1e696db2f6', 'OpenCode')
  }

  const save = (provider: MonthlySpendCapProvider, cap: number | undefined): void => {
    const next: MonthlySpendCaps = { ...caps }
    if (cap === undefined) {
      delete next[provider]
    } else {
      next[provider] = cap
    }
    void appStoreActions.updateSettings({ monthlySpendCapsUsd: next })
  }

  return (
    <div className="space-y-3 rounded-lg border border-border/60 bg-card/30 p-4">
      <SettingsSubsectionHeader
        title={t('auto.components.stats.MonthlySpendCaps.title', 'Monthly spend caps')}
        description={t(
          'auto.components.stats.MonthlySpendCaps.description',
          "For API-key logins with usage tracking on. Orca warns once at 70% and 85% of this month's estimated cost and tints the status bar. It never stops agents."
        )}
      />
      {MONTHLY_SPEND_CAP_PROVIDERS.map((provider) => (
        <NumberField
          key={provider}
          label={providerNames[provider]}
          value={monthlySpendCapFor(caps, provider) ?? undefined}
          min={1}
          step={1}
          placeholder={t('auto.components.stats.MonthlySpendCaps.none', 'No cap')}
          suffix={t('auto.components.stats.MonthlySpendCaps.unit', 'USD / month')}
          clearOnZero
          onChange={(cap) => save(provider, cap)}
          onClear={() => save(provider, undefined)}
        />
      ))}
    </div>
  )
}
