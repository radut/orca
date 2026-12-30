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
import type { CodexAccountHistoryPasses } from '../../../codex/history/shared-store/codex-account-history-passes'
import type { Store } from '../../../persistence/loading-store/store'
import type { HostAccountSelection } from './host-account-selection'
import { getWslManagedHomePath } from '../wsl/wsl-managed-accounts'
import type { CodexHomeLaunchOptions } from '../runtime-home-service-types'

/** Homes a workspace or project pin decides for a launch, ahead of the host selection. */
export class PinnedHostHome {
  constructor(
    private readonly deps: {
      store: Pick<Store, 'getSettings'>
      selection: Pick<HostAccountSelection, 'resolveHome'>
      historyPasses: Pick<CodexAccountHistoryPasses, 'isPreparedForLaunch'>
    }
  ) {}

  /** The saved host account a launch's workspace or project pins; a removed or WSL
   *  one pins nothing, so the launch follows the selection. */
  getAccount(target?: CodexAccountSelectionTarget): CodexManagedAccount | null {
    if (target?.runtime === 'wsl') {
      return null
    }
    const accountId = pinnedAccountIdForLaunch('codex', target)
    const account = accountId
      ? this.deps.store.getSettings().codexManagedAccounts.find((saved) => saved.id === accountId)
      : undefined
    return account && !getWslManagedHomePath(account) ? account : null
  }

  /** A pinned home. Unlike a selected account it never moves or clears the selection, and it
   *  refuses rather than run the launch under another account. */
  resolveHome(account: CodexManagedAccount): string {
    const resolved = this.deps.selection.resolveHome(account)
    if (resolved.kind === 'indeterminate') {
      throw new ManagedCodexHomeTemporarilyUnavailableError()
    }
    if (resolved.kind === 'untrusted') {
      throw new Error(PINNED_CODEX_HOME_UNUSABLE_MESSAGE)
    }
    return resolved.homePath
  }

  /** `verified` is the home a fenced launch already checked; the pin may have moved since. */
  prepareForLaunch(
    account: CodexManagedAccount,
    options: CodexHomeLaunchOptions | undefined,
    verified: { homePath: string | null } | null
  ): string {
    const homePath = this.resolveHome(account)
    if (options?.assertHome && !sameLaunchHomePath(verified?.homePath ?? null, homePath)) {
      throw launchAccountFencedError()
    }
    if (
      options?.reusePreparedLaunch &&
      !this.deps.historyPasses.isPreparedForLaunch(
        homePath,
        isCodexHistorySharedAcrossAccounts(this.deps.store.getSettings())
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
