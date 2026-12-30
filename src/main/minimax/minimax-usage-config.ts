import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import type { MiniMaxRateLimitConfig } from '../rate-limits/service/service-types'

/** An API key wins; the session cookie is read only when no key is saved. */
export async function readMiniMaxUsageConfig(
  settings: Pick<GlobalSettings, 'minimaxGroupId' | 'minimaxUsageModels' | 'minimaxEndpoint'>
): Promise<MiniMaxRateLimitConfig> {
  const { readMiniMaxApiKey } = await import('./minimax-api-key-store')
  const apiKey = (await readMiniMaxApiKey()) ?? ''
  const sessionCookie = apiKey
    ? ''
    : ((await (await import('./minimax-cookie-store')).readMiniMaxSessionCookie()) ?? '')
  return {
    sessionCookie,
    groupId: settings.minimaxGroupId,
    models: settings.minimaxUsageModels,
    endpoint: settings.minimaxEndpoint,
    apiKey
  }
}
