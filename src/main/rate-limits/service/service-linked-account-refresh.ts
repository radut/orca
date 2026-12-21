import type {
  ProviderRateLimits,
  UsageReadingAccount
} from '../../../shared/agent-usage/rate-limits/rate-limit-types'
import { usesLinkedLogin } from '../../agent-logins/agent-login-selection-route'
import { claudeOAuthUsageDisabledResult } from '../providers/claude/claude-usage-result'
import type { CodexRateLimitFetchOptions } from '../providers/codex/codex-rate-limit-fetch-options'
import { RateLimitServiceAccountRefresh } from './service-account-refresh'

export abstract class RateLimitServiceLinkedAccountRefresh extends RateLimitServiceAccountRefresh {
  /** A converted login's link moved: read the host's usage again as an account change. */
  refreshAfterLinkedAccountChange(provider: 'claude' | 'codex'): void {
    const target = provider === 'claude' ? this.claudeFetchTarget : this.codexFetchTarget
    if (target.runtime !== 'host') {
      return
    }
    const reading = this.state[provider]?.usageMetadata?.readingAccount
    const outgoing = reading?.runtime === 'host' ? reading.accountId : undefined
    const refresh =
      provider === 'claude'
        ? this.refreshForClaudeAccountChange(outgoing, target)
        : this.refreshForCodexAccountChange(outgoing, target)
    void refresh.catch((error: unknown) =>
      console.warn('[rate-limits] Could not read usage after a linked account change:', error)
    )
  }

  /** A linked host login reads usage from its login file, never a live status line. */
  protected override claudeUsageWithoutOAuth(): ProviderRateLimits {
    return this.claudeFetchTarget.runtime === 'host' && usesLinkedLogin('claude')
      ? claudeOAuthUsageDisabledResult()
      : super.claudeUsageWithoutOAuth()
  }

  /** A resolved home's usage fetch: its path, whose it is, and whether it reads the backend only. */
  protected codexHomeFetchOptions(home: {
    homePath: string | null
    readingAccount?: UsageReadingAccount
    backendUsageOnly?: boolean
  }): CodexRateLimitFetchOptions {
    return {
      codexHomePath: home.homePath,
      readingAccount: home.readingAccount,
      backendUsageOnly: home.backendUsageOnly
    }
  }
}
