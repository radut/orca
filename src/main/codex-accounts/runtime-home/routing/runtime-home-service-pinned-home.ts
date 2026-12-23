import { launchAccountFencedError } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import { isCodexHistorySharedAcrossAccounts } from './codex-history-sharing'
import {
  getSystemCodexHomePath,
  syncSystemCodexResourcesIntoManagedHome
} from '../../../codex/configuration/homes/codex-home-paths'
import { syncSystemConfigIntoManagedCodexHome } from '../../../codex/configuration/settings/codex-config-mirror'
import type { CodexAccountSelectionTarget } from '../../../../shared/agent-accounts/codex/codex-selection-lane'
import {
  ManagedCodexHomeTemporarilyUnavailableError,
  PINNED_CODEX_HOME_UNUSABLE_MESSAGE
} from '../../managed-homes/host-codex-managed-home-ownership'
import { pinnedAccountIdForLaunch } from '../../../providers/accounts/workspace-account-pin'
import type { CodexManagedAccount } from '../../../../shared/agent-accounts/managed-account-types'
import { sameLaunchHomePath } from './self-contained-managed-home-resolution'
import { CodexRuntimeHomeRouting } from './runtime-home-service-home-routing'
import type { CodexHomeLaunchOptions } from '../runtime-home-service-types'

/** Homes a workspace or project pin decides for a launch, ahead of the host selection. */
export abstract class CodexRuntimeHomePinnedHome extends CodexRuntimeHomeRouting {
  /** The saved host account a launch's workspace or project pins; a removed or WSL
   *  one pins nothing, so the launch follows the selection. */
  getPinnedHostAccount(target?: CodexAccountSelectionTarget): CodexManagedAccount | null {
    if (target?.runtime === 'wsl') {
      return null
    }
    const accountId = pinnedAccountIdForLaunch('codex', target)
    const account = accountId
      ? this.store.getSettings().codexManagedAccounts.find((saved) => saved.id === accountId)
      : undefined
    return account && !this.getWslManagedHomePath(account) ? account : null
  }

  /** A pinned home. Unlike a selected account it never moves or clears the selection, and it
   *  refuses rather than run the launch under another account. */
  protected resolvePinnedManagedHome(account: CodexManagedAccount): string {
    const resolved = this.resolveSelfContainedManagedHome(account)
    if (resolved.kind === 'indeterminate') {
      throw new ManagedCodexHomeTemporarilyUnavailableError()
    }
    if (resolved.kind === 'untrusted') {
      throw new Error(PINNED_CODEX_HOME_UNUSABLE_MESSAGE)
    }
    return resolved.homePath
  }

  /** `verified` is the home a fenced launch already checked; the pin may have moved since. */
  protected preparePinnedManagedHomeForLaunch(
    account: CodexManagedAccount,
    options: CodexHomeLaunchOptions | undefined,
    verified: { homePath: string | null } | null
  ): string {
    const homePath = this.resolvePinnedManagedHome(account)
    if (options?.assertHome && !sameLaunchHomePath(verified?.homePath ?? null, homePath)) {
      throw launchAccountFencedError()
    }
    if (
      options?.reusePreparedLaunch &&
      !this.accountHistoryPasses.isPreparedForLaunch(
        homePath,
        isCodexHistorySharedAcrossAccounts(this.store.getSettings())
      )
    ) {
      throw launchAccountFencedError()
    }
    syncSystemCodexResourcesIntoManagedHome(homePath)
    if (options?.reusePreparedLaunch) {
      return homePath
    }
    const mirrorHomes = { runtimeHomePath: homePath, systemHomePath: getSystemCodexHomePath() }
    if (options?.deferConfigSync) {
      options.deferConfigSync(mirrorHomes)
    } else {
      syncSystemConfigIntoManagedCodexHome(mirrorHomes)
    }
    return homePath
  }
}
