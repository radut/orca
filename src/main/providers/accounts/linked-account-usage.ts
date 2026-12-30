import { getAgentLoginSlots } from '../../runtime/agent-logins/agent-login-slot-registry'
import { resolveLinkedLoginUsageSource } from '../../runtime/agent-logins/agent-login-usage-source'
import type { ClaudeRuntimeAuthPreparation } from '../../claude-accounts/runtime-auth/runtime-auth-types'
import type { CodexRateLimitHomeResolution } from '../../codex-accounts/runtime-home/runtime-home-service-types'

export async function resolveLinkedClaudeUsage(): Promise<ClaudeRuntimeAuthPreparation | null> {
  const linked = await resolveLinkedLoginUsageSource(getAgentLoginSlots(), 'claude')
  if (linked.kind === 'unconverted') {
    return null
  }
  const base = { runtime: 'host', envPatch: {} } satisfies Pick<
    ClaudeRuntimeAuthPreparation,
    'runtime' | 'envPatch'
  >
  if (linked.kind === 'unavailable') {
    return {
      ...base,
      configDir: '',
      provenance: 'linked:unavailable',
      usageError: 'Claude usage is unavailable.'
    }
  }
  return {
    ...base,
    configDir: linked.home,
    provenance: `linked:${linked.account.accountId}:system`,
    readingAccount: linked.account
  }
}

export async function resolveLinkedCodexUsage(): Promise<CodexRateLimitHomeResolution | null> {
  const linked = await resolveLinkedLoginUsageSource(getAgentLoginSlots(), 'codex')
  if (linked.kind === 'unconverted') {
    return null
  }
  if (linked.kind === 'unavailable') {
    return { kind: 'skip' }
  }
  return {
    kind: 'ready',
    codexHomePath: linked.home,
    readingAccount: linked.account,
    backendUsageOnly: true
  }
}
