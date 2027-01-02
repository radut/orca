import type { Store } from '../../persistence/loading-store/store'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { RateLimitService } from '../../rate-limits/service/rate-limit-service'
import type { ClaudeRuntimeAuthService } from '../runtime-auth-service'
import type { SelectionRouter } from './claude-listing-logins'

export type ClaudeAccountSettings = Pick<
  GlobalSettings,
  | 'claudeManagedAccounts'
  | 'activeClaudeManagedAccountId'
  | 'activeClaudeManagedAccountIdsByRuntime'
  | 'managedAccountDisplayNames'
  | 'automaticAccountSwitchFloors'
>

export type ClaudeAccountStore = Pick<Store, 'updateSettingsAndFlush'> & {
  getSettings: () => ClaudeAccountSettings
  updateSettings: (
    patch: Partial<ClaudeAccountSettings>,
    options?: { notifyListeners?: boolean }
  ) => unknown
}

export type ClaudeAccountRuntime = Pick<
  ClaudeRuntimeAuthService,
  'syncForCurrentSelection' | 'publishAll' | 'removeAccountFolder' | 'prepareAccountFolder'
> & {
  router: SelectionRouter
}

export type ClaudeAccountUsage = Pick<
  RateLimitService,
  'evictInactiveClaudeCache' | 'refreshForClaudeAccountChange'
> &
  Partial<Pick<RateLimitService, 'deleteAccountReadings'>>
