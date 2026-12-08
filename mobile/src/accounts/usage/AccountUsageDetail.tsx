import { ProviderUsageWindows } from '../ProviderUsageWindows'
import type { ProviderRateLimits } from '../accounts-snapshot'
import { UsageStatusNote } from './UsageStatusNote'

export function AccountUsageDetail({
  usage,
  now,
  isFetching
}: {
  usage: ProviderRateLimits | null
  now: number
  isFetching?: boolean
}) {
  return (
    <>
      <ProviderUsageWindows limits={usage} now={now} isFetching={isFetching} showEmptyWindows />
      {usage ? <UsageStatusNote limits={usage} /> : null}
    </>
  )
}
