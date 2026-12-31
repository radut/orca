import type { ReactNode } from 'react'
import { ListRow } from '../components/list/ListGroup'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { ProviderUsageWindows } from './ProviderUsageWindows'
import { hasActiveProviderUsage } from './usage/usage-selectors'
import type { getSystemDefaultProviderUsage } from './usage/usage-selectors'

/** The agent's own login, before it is converted; afterwards the selected account's row is it. */
export function SystemDefaultAccountRow({
  usage,
  now,
  accessory,
  selected,
  linked,
  place,
  onPress
}: {
  usage: ReturnType<typeof getSystemDefaultProviderUsage>
  now: number
  accessory?: ReactNode
  selected: boolean
  /** Converted: System default is the selected account's link, shown on its row. */
  linked: boolean
  /** Where the agent's own login lives, when the computer names it. */
  place?: string | null
  onPress?: () => void
}) {
  const t = useMobileTranslation()
  if (linked) {
    return null
  }
  return (
    // A blocked row drops its press instead of dimming, so the picked one keeps full contrast.
    <ListRow
      title={t('accounts.screen.default', 'System default')}
      subtitle={[t('accounts.screen.agentLogin', "Use the agent's own login"), place]
        .filter(Boolean)
        .join(' · ')}
      detail={
        hasActiveProviderUsage(usage.limits) ? (
          <ProviderUsageWindows
            limits={usage.limits}
            now={now}
            isFetching={usage.isFetching}
            showEmptyWindows
          />
        ) : undefined
      }
      accessory={accessory}
      selected={selected}
      onPress={onPress}
    />
  )
}
