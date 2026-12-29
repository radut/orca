import { launchAccountFencedError } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import { isCodexHistorySharedAcrossAccounts } from './codex-history-sharing'
import {
  getSystemCodexHomePath,
  syncSystemCodexResourcesIntoManagedHome
} from '../../../codex/configuration/homes/codex-home-paths'
import {
  codexAuthIdentityCurrent,
  codexReplayAuthEpochForHome
} from '../../../codex/structured/launch/codex-auth-epoch'
import { syncSystemConfigIntoManagedCodexHome } from '../../../codex/configuration/settings/codex-config-mirror'
import type { CodexAccountSelectionTarget } from '#shared/agent-accounts/codex/codex-selection-lane'
import { ManagedCodexHomeTemporarilyUnavailableError } from '../../managed-homes/host-codex-managed-home-ownership'
import {
  pinnedAccountIdForLaunch,
  pinnedAccountUnavailable
} from '../../../providers/accounts/workspace-account-pin'
import { SYSTEM_DEFAULT_ACCOUNT_PIN } from '#shared/agent-accounts/agent-account-pin'
import { normalizeRuntimePathForComparison } from '#shared/file-access/cross-platform-path'
import type { CodexManagedAccount } from '#shared/agent-accounts/managed-account-types'
import type { CodexAccountHistoryPasses } from '../../../codex/history/shared-store/codex-account-history-passes'
import type { Store } from '../../../persistence/loading-store/store'
import type { HostAccountHistory } from './host-account-history'
import type { HostAccountSelection } from './host-account-selection'
import { getWslManagedHomePath } from '../wsl/wsl-managed-accounts'
import { assertStableHostLaunchHome } from './runtime-home-launch-fencing'
import type {
  CodexHomeLaunchOptions,
  CodexSelfContainedManagedHomeResolution
} from '../runtime-home-service-types'

/** Homes a workspace or project pin decides for a launch, ahead of the host selection. */
export class PinnedHostHome {
  constructor(
    private readonly deps: {
      store: Pick<Store, 'getSettings'>
      selection: Pick<HostAccountSelection, 'resolveHome' | 'resolveHomeAsync'>
      history: Pick<HostAccountHistory, 'prepare'>
      historyPasses: Pick<CodexAccountHistoryPasses, 'isPreparedForLaunch'>
    }
  ) {}

  /** The saved host account a launch's workspace, project or `--account` pins; a WSL one pins
   *  nothing, so the launch follows the selection, and a removed one refuses it. */
  getAccount(target?: CodexAccountSelectionTarget): CodexManagedAccount | null {
    if (target?.runtime === 'wsl') {
      return null
    }
    const accountId = this.pinnedAccountId(target)
    const account = this.accounts().find((saved) => saved.id === accountId)
    return account && !getWslManagedHomePath(account) ? account : null
  }

  /** A host launch whose workspace or project pins System default, whatever the selection. */
  pinsSystemDefault(target?: CodexAccountSelectionTarget): boolean {
    return target?.runtime !== 'wsl' && this.pinnedAccountId(target) === SYSTEM_DEFAULT_ACCOUNT_PIN
  }

  /** True when a pin saved on this host decides the launch's home, not a selection. */
  hasPin(target?: CodexAccountSelectionTarget): boolean {
    return this.getAccount(target) !== null || this.pinsSystemDefault(target)
  }

  /** A pinned home. Unlike a selected account it never moves or clears the selection, and it
   *  refuses rather than run the launch under another account. */
  resolveHome(account: CodexManagedAccount): string {
    return pinnedHomePath(this.deps.selection.resolveHome(account))
  }

  /** The home a pin decides for a read: undefined when no pin applies, null for System default. */
  resolveReadOnly(target?: CodexAccountSelectionTarget): string | null | undefined {
    const pinned = this.getAccount(target)
    if (pinned) {
      return this.resolveHome(pinned)
    }
    return this.pinsSystemDefault(target) ? null : undefined
  }

  /** resolveReadOnly with a saved pin's ownership check off the main thread. */
  resolveReadOnlyNonBlocking(
    target?: CodexAccountSelectionTarget
  ): Promise<string> | null | undefined {
    const pinned = this.getAccount(target)
    if (pinned) {
      return this.deps.selection.resolveHomeAsync(pinned).then(pinnedHomePath)
    }
    return this.pinsSystemDefault(target) ? null : undefined
  }

  /** A launch a pin decides; a System default pin leaves CODEX_HOME uninjected. */
  async prepareLaunch(
    target: CodexAccountSelectionTarget | undefined,
    options?: CodexHomeLaunchOptions
  ): Promise<string | null> {
    const pinned = this.getAccount(target)
    if (pinned) {
      return this.prepareForLaunch(pinned, target, options)
    }
    if (options?.assertHome) {
      await assertStableHostLaunchHome({
        assertHome: options.assertHome,
        resolveReadOnly: async () => {
          if (!this.pinsSystemDefault(target)) {
            throw launchAccountFencedError()
          }
          return { homePath: null, selfContained: null }
        }
      })
    }
    return null
  }

  /** A pinned launch that first finishes linking that account's history. */
  async prepareWithHistory(
    pinned: CodexManagedAccount,
    target: CodexAccountSelectionTarget | undefined,
    options?: CodexHomeLaunchOptions
  ): Promise<string> {
    const pinnedHome = this.resolveHome(pinned)
    // The sharing setting may change during a pass, so prepare until it held still.
    let shared: boolean | null = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const sharedNow = isCodexHistorySharedAcrossAccounts(this.deps.store.getSettings())
      if (sharedNow === shared) {
        break
      }
      await this.deps.history.prepare(pinnedHome, { forLaunch: true })
      shared = sharedNow
    }
    // The home whose history just finished, even if the pin changed during that pass; an account
    // removed meanwhile may keep its folder when deletion fails, so check it is still saved.
    if (!this.isSaved(pinned)) {
      throw pinnedAccountUnavailable('codex')
    }
    return this.prepareForLaunch(pinned, target, options)
  }

  private async prepareForLaunch(
    account: CodexManagedAccount,
    target: CodexAccountSelectionTarget | undefined,
    options?: CodexHomeLaunchOptions
  ): Promise<string> {
    const homePath = this.resolveHome(account)
    if (options?.assertHome) {
      const pinBefore = this.getAccount(target)?.id
      const authEpochBefore = codexReplayAuthEpochForHome(homePath)
      if (!codexAuthIdentityCurrent(homePath, authEpochBefore)) {
        throw launchAccountFencedError()
      }
      await options.assertHome(homePath)
      // The pin, its home or its login may move while the evidence is read; launch only the home it checked.
      if (
        this.getAccount(target)?.id !== pinBefore ||
        !codexAuthIdentityCurrent(homePath, authEpochBefore) ||
        !this.isSaved(account) ||
        normalizeRuntimePathForComparison(this.resolveHome(account)) !==
          normalizeRuntimePathForComparison(homePath)
      ) {
        throw launchAccountFencedError()
      }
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

  private accounts(): CodexManagedAccount[] {
    return this.deps.store.getSettings().codexManagedAccounts
  }

  private isSaved(account: CodexManagedAccount): boolean {
    return this.accounts().some((saved) => saved.id === account.id)
  }

  private pinnedAccountId(target?: CodexAccountSelectionTarget): string | null {
    const accounts = this.accounts()
    return pinnedAccountIdForLaunch('codex', target, (id) => accounts.some((a) => a.id === id))
  }
}

function pinnedHomePath(resolved: CodexSelfContainedManagedHomeResolution): string {
  if (resolved.kind === 'indeterminate') {
    throw new ManagedCodexHomeTemporarilyUnavailableError()
  }
  if (resolved.kind === 'untrusted') {
    throw pinnedAccountUnavailable('codex')
  }
  return resolved.homePath
}
