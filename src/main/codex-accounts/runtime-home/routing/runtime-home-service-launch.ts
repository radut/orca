import { launchAccountFencedError } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import { resolveHostCodexSessionSourceHome } from '../../../codex/history/rollouts/codex-session-source-home'
import { usesLinkedLogin } from '../../../agent-logins/agent-login-selection-route'
import { startSystemCodexSessionBridgeInBackground } from '../../../codex/history/bridges/codex-session-bridge'
import { isCodexHistorySharedAcrossAccounts } from './codex-history-sharing'
import {
  getOrcaManagedCodexHomePath,
  getSystemCodexHomePath,
  syncSystemCodexResourcesIntoManagedHome
} from '../../../codex/configuration/homes/codex-home-paths'
import { syncSystemConfigIntoManagedCodexHome } from '../../../codex/configuration/settings/codex-config-mirror'
import { normalizeRuntimePathForComparison } from '../../../../shared/file-access/cross-platform-path'
import { normalizeCodexRuntimeSelection } from '../../account-management/runtime-selection'
import type { CodexAccountSelectionTarget } from '../../../../shared/agent-accounts/codex/codex-selection-lane'
import { hasCustomCodexHomeOverrideForLaunch } from '../../../codex/configuration/homes/codex-real-home-path'
import {
  markCodexSessionBackfillMarkerNeedsFullScan,
  markCodexSessionBackfillMarkerPending
} from '../../../codex/history/backfill/codex-session-backfill-marker'
import { resolveCodexSessionBackfillPaths } from '../../../codex/history/backfill/codex-session-backfill-paths'
import {
  assertStableHostLaunchHome,
  prepareHostAccountHistoryForLaunch,
  prepareHostManagedAccountLaunch,
  type VerifiedStableHostLaunchHome
} from './runtime-home-launch-fencing'
import { CodexRuntimeHomeLaunchReadOnly } from './runtime-home-service-launch-read-only'
import { blockedWslDistroForExec } from '../../../wsl/discovery/wsl-background-exec-gate'
import { getWslHomeAsync } from '../../../wsl/discovery/distro-catalog'
import type { CodexHomeLaunchOptions } from '../runtime-home-service-types'

export abstract class CodexRuntimeHomeLaunch extends CodexRuntimeHomeLaunchReadOnly {
  protected initializeLastSyncedState(): void {
    const settings = this.store.getSettings()
    const activeAccount = this.getActiveAccount(
      settings.codexManagedAccounts,
      normalizeCodexRuntimeSelection(settings).host
    )
    // WSL selection must not make cold-start reconciliation treat host auth as previously managed.
    this.lastSyncedAccountId = this.getWslManagedHomePath(activeAccount)
      ? null
      : normalizeCodexRuntimeSelection(settings).host
  }

  /** Prepare the launch home without waiting for background history bridging. */
  prepareForCodexLaunch(
    target?: CodexAccountSelectionTarget,
    launchEnv?: NodeJS.ProcessEnv,
    options?: CodexHomeLaunchOptions
  ): Promise<string | null> {
    return this.prepareForCodexLaunchInternal(target, launchEnv, options, false)
  }

  private async prepareForCodexLaunchInternal(
    target?: CodexAccountSelectionTarget,
    launchEnv?: NodeJS.ProcessEnv,
    options?: CodexHomeLaunchOptions,
    ensureHistoryPrepared = false
  ): Promise<string | null> {
    const assertStableHome = (): Promise<VerifiedStableHostLaunchHome | null> =>
      options?.assertHome
        ? assertStableHostLaunchHome({
            assertHome: options.assertHome,
            resolveReadOnly: () =>
              this.resolveHostCodexHomeForLaunchReadOnlyAsync(launchEnv, true, target)
          })
        : Promise.resolve(null)
    const sharedBefore = isCodexHistorySharedAcrossAccounts(this.store.getSettings())
    const initialStableHome = await assertStableHome()
    if (
      options?.assertHome &&
      options.reusePreparedLaunch &&
      isCodexHistorySharedAcrossAccounts(this.store.getSettings()) !== sharedBefore
    ) {
      throw launchAccountFencedError()
    }
    if (target?.runtime === 'wsl') {
      const wslTarget = this.resolveWslDefaultTarget(target)
      const homePath = this.getWslCodexHomePathForSelection(wslTarget)
      this.startLegacyWslAuthDrain(wslTarget)
      // No caller prepares a WSL launch synchronously; the async path awaits this sync.
      void this.syncWslConfigAndGlobalInstructionsForLaunch(wslTarget, homePath)
      void this.prepareWslAccountHistory(wslTarget, homePath)
      return homePath
    }
    // A pinned launch runs its own account's home, even while a converted login is linked in place.
    const pinned = this.getPinnedHostAccount(target)
    if (pinned) {
      return this.preparePinnedManagedHomeForLaunch(pinned, options, initialStableHome)
    }
    if (usesLinkedLogin('codex')) {
      return null
    }
    const hadSelfContainedAccount =
      Boolean(initialStableHome?.selfContained) ||
      this.getSelfContainedManagedHostAccount() !== null
    const perAccountHome = await prepareHostManagedAccountLaunch({
      options,
      sharedBefore,
      initialStableHome,
      getSelfContainedAccount: () => this.getSelfContainedManagedHostAccount(),
      isHistoryShared: () => isCodexHistorySharedAcrossAccounts(this.store.getSettings()),
      isPreparedForLaunch: (homePath, shared) =>
        this.accountHistoryPasses.isPreparedForLaunch(homePath, shared),
      ensureHistoryPrepared:
        ensureHistoryPrepared && !options?.assertHome
          ? (homePath) => this.prepareAccountHistory(homePath, { forLaunch: true })
          : undefined,
      resolveSelfContainedHomeAsync: (account) =>
        this.resolveSelfContainedManagedHomeAsync(account),
      prepareManagedHome: (account, unavailable, deferConfigSync, assertHome, preResolved) =>
        this.prepareSelfContainedManagedHomeForLaunch(
          account,
          unavailable,
          deferConfigSync,
          assertHome,
          preResolved
        )
    })
    if (perAccountHome) {
      return perAccountHome
    }
    if (options?.assertHome && hadSelfContainedAccount) {
      await assertStableHome()
    }
    if (this.isHostSystemDefaultRealHomeSelected(launchEnv)) {
      // Null leaves CODEX_HOME uninjected; refresh the retired mirror only for retained panes.
      this.copyMirrorLoginIntoEmptySystemHome()
      this.reconcileLegacySharedHomeForRetainedPanes()
      return null
    }
    this.invalidateBackfillAfterManagedSystemDefaultLaunch(launchEnv)
    this.syncForCurrentSelection(target, launchEnv)
    if (options?.assertHome) {
      await assertStableHome()
    }
    syncSystemCodexResourcesIntoManagedHome()
    if (options?.reusePreparedLaunch) {
      return this.getRuntimeHomePath()
    }
    if (options?.deferConfigSync) {
      options.deferConfigSync({
        runtimeHomePath: getOrcaManagedCodexHomePath(),
        systemHomePath: getSystemCodexHomePath()
      })
    } else {
      syncSystemConfigIntoManagedCodexHome()
    }
    // Keep large history scans off the launch path.
    if (
      isCodexHistorySharedAcrossAccounts(this.store.getSettings()) &&
      !this.isHostHistorySourceInWsl()
    ) {
      void startSystemCodexSessionBridgeInBackground(
        {},
        resolveHostCodexSessionSourceHome(this.store.getSettings())
      )
    }
    return this.getRuntimeHomePath()
  }

  async prepareForCodexLaunchAsync(
    target?: CodexAccountSelectionTarget,
    launchEnv?: NodeJS.ProcessEnv,
    options?: CodexHomeLaunchOptions
  ): Promise<string | null> {
    if (options?.reusePreparedLaunch) {
      if (target?.runtime === 'wsl') {
        throw launchAccountFencedError()
      }
      return this.prepareForCodexLaunch(target, launchEnv, options)
    }
    if (options?.assertHome) {
      await assertStableHostLaunchHome({
        assertHome: options.assertHome,
        resolveReadOnly: () =>
          this.resolveHostCodexHomeForLaunchReadOnlyAsync(launchEnv, true, target)
      })
    }
    const pinned = this.getPinnedHostAccount(target)
    if (pinned) {
      await this.prepareAccountHistory(this.resolvePinnedManagedHome(pinned), { forLaunch: true })
      return this.prepareForCodexLaunch(target, launchEnv, options)
    }
    if (target?.runtime !== 'wsl') {
      if (usesLinkedLogin('codex')) {
        return null
      }
      await prepareHostAccountHistoryForLaunch({
        assertHome: options?.assertHome,
        getSelfContainedAccount: () => this.getSelfContainedManagedHostAccount(),
        resolveSelfContainedHomeAsync: (account) =>
          this.resolveSelfContainedManagedHomeAsync(account),
        isHistoryShared: () => isCodexHistorySharedAcrossAccounts(this.store.getSettings()),
        prepareAccountHistory: (accountHome) =>
          this.prepareAccountHistory(accountHome, { forLaunch: true })
      })
      this.prepareAllAccountHistoryInBackground()
      this.importCodexHistoryInBackground()
      return this.prepareForCodexLaunchInternal(target, launchEnv, options, true)
    }
    const wslTarget = this.resolveWslDefaultTarget(target)
    // A passive restore reaches this before its hold (#35813); the probe, drain, sync and bridge
    // below would each start a stopped distro (E9). A user act passes and does them all.
    if (await blockedWslDistroForExec(wslTarget.wslDistro)) {
      return this.getWslCodexHomePathForSelection(wslTarget, { probeHome: false })
    }
    const distro = wslTarget.wslDistro?.trim()
    if (distro && process.platform === 'win32') {
      // Warm the guest-home cache off the main thread, so the sync reads below skip a 5 s wsl.exe.
      await getWslHomeAsync(distro)
    }
    const homePath = this.getWslCodexHomePathForSelection(wslTarget)
    // Drain potentially fresher retired-home credentials before the first direct-home spawn.
    await this.startLegacyWslAuthDrain(wslTarget, { throwOnFailure: true })
    // Codex must start on linked history (and the guest's sqlite_home line) in this home.
    await this.prepareWslAccountHistory(wslTarget, homePath)
    // WSL moves aren't counted, but an install with only WSL homes still reports how many.
    this.accountHistoryPasses.reportMoves()
    await this.syncWslConfigAndGlobalInstructionsForLaunch(wslTarget, homePath)
    return homePath
  }

  beginHostSystemDefaultSessionMigrationLaunch(
    codexHomePath: string | null,
    options: { reattached?: boolean; launchEnv?: NodeJS.ProcessEnv } = {}
  ): boolean | null {
    // A WSL source still reaches invalidation, which records the full scan its launch will owe.
    if (
      !this.isHostSystemDefaultSessionMigrationRouteSelected() ||
      (!codexHomePath && !options.reattached) ||
      (codexHomePath &&
        normalizeRuntimePathForComparison(codexHomePath) !==
          normalizeRuntimePathForComparison(this.getRuntimeHomePath()))
    ) {
      return null
    }
    // An older pass can clear launch preparation while PTY spawn awaits recovery.
    return this.invalidateBackfillAfterManagedSystemDefaultLaunch(
      options.reattached && !codexHomePath ? undefined : options.launchEnv
    )
  }

  isHostSystemDefaultSessionMigrationEligible(): boolean {
    return (
      this.isHostSystemDefaultSessionMigrationRouteSelected() && !this.isHostHistorySourceInWsl()
    )
  }

  private isHostSystemDefaultSessionMigrationRouteSelected(): boolean {
    return (
      normalizeCodexRuntimeSelection(this.store.getSettings()).host === null &&
      !hasCustomCodexHomeOverrideForLaunch()
    )
  }

  prepareHostSystemDefaultSessionMigrationPass(
    fullScanRequired = false,
    newFullScanRequest = false
  ): boolean {
    if (this.isHostHistorySourceInWsl()) {
      return false
    }
    const paths = resolveCodexSessionBackfillPaths(
      resolveHostCodexSessionSourceHome(this.store.getSettings())
    )
    const target = normalizeRuntimePathForComparison(paths.systemSessionsRoot)
    if (
      this.hostSystemDefaultSessionMigrationPending &&
      this.pendingHostSystemDefaultSessionMigrationTarget !== target
    ) {
      this.pendingHostSystemDefaultSessionMigrationNeedsFullScan = true
      this.pendingHostSystemDefaultSessionMigrationTarget = target
    }
    this.pendingHostSystemDefaultSessionMigrationNeedsFullScan ||= fullScanRequired
    if (this.pendingHostSystemDefaultSessionMigrationNeedsFullScan) {
      markCodexSessionBackfillMarkerNeedsFullScan(paths.markerPath, newFullScanRequest)
    }
    // Persist launch debt so force-quit recovery resumes the bounded walk.
    const markerOwesFullScan = markCodexSessionBackfillMarkerPending(
      paths.markerPath,
      paths.systemSessionsRoot
    )
    // Carry durable full-scan demand across restarts.
    this.pendingHostSystemDefaultSessionMigrationNeedsFullScan ||= markerOwesFullScan
    return this.pendingHostSystemDefaultSessionMigrationNeedsFullScan
  }

  finishHostSystemDefaultSessionMigrationPass(): void {
    this.hostSystemDefaultSessionMigrationPending = false
    this.pendingHostSystemDefaultSessionMigrationNeedsFullScan = false
    this.pendingHostSystemDefaultSessionMigrationTarget = null
  }
}
