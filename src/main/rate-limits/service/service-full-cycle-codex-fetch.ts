import type { ProviderRateLimits } from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import { providerDisabledUsageSnapshot } from './disabled-usage-snapshot'
import type { StartFullCycleProviderFetchesArgs } from './service-full-cycle-fetchers'

/** A full cycle's Codex reading, started with the other providers' fetches. */
export function startFullCycleCodexFetch(
  args: StartFullCycleProviderFetchesArgs,
  codexSignal: AbortSignal
): ProviderRateLimits | Promise<ProviderRateLimits> {
  return args.codexFetchGated
    ? Promise.resolve(
        args.codexDisabled
          ? providerDisabledUsageSnapshot('codex')
          : // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: gated slot preserves prior reading without applying it.
            (args.previousState.codex as ProviderRateLimits)
      )
    : (args.missingWslCodexHome ??
        import('../providers/codex/codex-fetcher').then(({ fetchCodexRateLimits }) =>
          codexSignal.aborted
            ? providerDisabledUsageSnapshot('codex')
            : fetchCodexRateLimits({
                codexHomePath: args.codexHomePath,
                readingAccount: args.codexHome.readingAccount,
                backendUsageOnly: args.codexHome.backendUsageOnly,
                networkProxySettings: args.networkProxySettings,
                signal: codexSignal
              })
        ))
}
