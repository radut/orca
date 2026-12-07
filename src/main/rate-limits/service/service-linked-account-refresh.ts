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
}
