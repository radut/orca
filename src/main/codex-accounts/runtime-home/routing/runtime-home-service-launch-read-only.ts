import { usesLinkedLogin } from '../../../agent-logins/agent-login-selection-route'
import { resolveOrcaManagedCodexHomePath } from '../../../codex/configuration/homes/codex-home-paths'
import { hasCustomCodexHomeOverrideForLaunch } from '../../../codex/configuration/homes/codex-real-home-path'
import { ManagedCodexHomeTemporarilyUnavailableError } from '../../managed-homes/host-codex-managed-home-ownership'
import {
  resolveHostLaunchHomeReadOnlyAsync,
  type ResolvedHostLaunchHome
} from './self-contained-managed-home-resolution'
import { CodexRuntimeHomeRouting } from './runtime-home-service-home-routing'

/** Side-effect-free predictions of the home a host Codex launch would use. */
export abstract class CodexRuntimeHomeLaunchReadOnly extends CodexRuntimeHomeRouting {
  protected resolveUntrustedManagedFallbackHomeReadOnly(env?: NodeJS.ProcessEnv): string | null {
    // Predict launch's route after deselection while leaving the selection untouched.
    return hasCustomCodexHomeOverrideForLaunch(env) ? resolveOrcaManagedCodexHomePath() : null
  }

  protected resolveNonManagedHostHomeReadOnly(env?: NodeJS.ProcessEnv): string | null {
    // Avoid getRuntimeHomePath(), which creates the mirror directory.
    return this.isHostSystemDefaultRealHomeSelected(env) ? null : resolveOrcaManagedCodexHomePath()
  }

  protected resolveHostCodexHomeForLaunchReadOnlyAsync(
    launchEnv?: NodeJS.ProcessEnv,
    failOnDrift = false
  ): Promise<ResolvedHostLaunchHome> {
    if (usesLinkedLogin('codex')) {
      return Promise.resolve({ homePath: null, selfContained: null })
    }
    return resolveHostLaunchHomeReadOnlyAsync({
      getSelfContainedAccount: () => this.getSelfContainedManagedHostAccount(),
      resolveSelfContainedHomeAsync: (a) => this.resolveSelfContainedManagedHomeAsync(a),
      resolveNonManagedHome: () => this.resolveNonManagedHostHomeReadOnly(launchEnv),
      resolveUntrustedFallbackHome: () =>
        this.resolveUntrustedManagedFallbackHomeReadOnly(launchEnv),
      failOnDrift
    })
  }

  /** Resolve the launch home without side effects for catalog reads; null means real ~/.codex. */
  resolveHostCodexHomePathForLaunchReadOnly(launchEnv?: NodeJS.ProcessEnv): string | null {
    if (usesLinkedLogin('codex')) {
      return null
    }
    const account = this.getSelfContainedManagedHostAccount()
    if (!account) {
      return this.resolveNonManagedHostHomeReadOnly(launchEnv)
    }
    const resolved = this.resolveSelfContainedManagedHome(account)
    if (resolved.kind === 'owned') {
      return resolved.homePath
    }
    if (resolved.kind === 'indeterminate') {
      // Keep reads under the selected account; an unreadable home cannot imply system default.
      throw new ManagedCodexHomeTemporarilyUnavailableError()
    }
    return this.resolveUntrustedManagedFallbackHomeReadOnly(launchEnv)
  }

  /** Resolves synchronously when no managed host account is selected, and asynchronously otherwise. */
  resolveHostCodexHomePathForLaunchReadOnlyNonBlocking(
    launchEnv?: NodeJS.ProcessEnv
  ): string | null | Promise<string | null> {
    if (usesLinkedLogin('codex')) {
      return null
    }
    if (!this.getSelfContainedManagedHostAccount()) {
      return this.resolveNonManagedHostHomeReadOnly(launchEnv)
    }
    return this.resolveHostCodexHomeForLaunchReadOnlyAsync(launchEnv).then((res) => res.homePath)
  }
}
