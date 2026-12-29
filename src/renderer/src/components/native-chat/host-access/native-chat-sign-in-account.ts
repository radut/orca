import {
  getManagedAccountDisplayName,
  getManagedAccountInlineLabel,
  getOptionalEmailAccountInlineLabel
} from '../../../../../shared/agent-accounts/managed-account-display-names'
import type {
  ClaudeRateLimitAccountsState,
  CodexRateLimitAccountsState
} from '../../../../../shared/agent-accounts/managed-account-types'
import type {
  AgentSessionAccountKind,
  AgentSessionUnavailable
} from '../../../../../shared/agent-session/failures/agent-session-availability'
import type {
  AntigravityAccountUsage,
  RateLimitRuntimeTarget
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  readAgentSessionFailureFact,
  type AgentSessionFailureFact
} from '../../../../../shared/agent-session/failures/agent-session-failure'
import type {
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { agentSessionLatestFailureLine } from '../../../../../shared/agent-session/failures/agent-session-visible-failures'

type Submission = Pick<AgentJournalSubmission, 'dispatchState' | 'rejection' | 'submittedSequence'>

/** The chat's current failure: the newer of its latest unresolved failure line and its latest
 *  send, when that send was refused. A send that went through after the line, or a successful turn
 *  after either, leaves none. */
function currentFailure(
  items: readonly AgentJournalRenderItem[],
  submissions: readonly Submission[]
): AgentSessionFailureFact | undefined {
  const latest = submissions.at(-1)
  // Older hosts don't say where a send sits; it is then taken as the newest thing that happened.
  const sentAt = latest ? (latest.submittedSequence ?? Number.POSITIVE_INFINITY) : null
  const lastItemSequence = items.at(-1)?.sequence ?? Number.NEGATIVE_INFINITY
  if (latest && sentAt !== null && sentAt > lastItemSequence) {
    return latest.dispatchState === 'rejected'
      ? readAgentSessionFailureFact(latest.rejection)
      : undefined
  }
  const { line, resolvedAt } = agentSessionLatestFailureLine(items)
  if (
    latest &&
    sentAt !== null &&
    sentAt > resolvedAt &&
    sentAt > (line?.sequence ?? Number.NEGATIVE_INFINITY)
  ) {
    return latest.dispatchState === 'rejected'
      ? readAgentSessionFailureFact(latest.rejection)
      : undefined
  }
  return line?.fact
}

/** Which account a chat's sign-in is for: the host's verdict or the failed launch, else the chat's
 *  current failure, else the bot kickoff's refusal. A failure that no longer stands names none. */
export function nativeChatSignInAccount(input: {
  unavailable: AgentSessionUnavailable | null | undefined
  launchDetails: unknown
  items: readonly AgentJournalRenderItem[]
  submissions: readonly Submission[] | undefined
  kickoff?: { account?: AgentSessionAccountKind } | null
}): AgentSessionAccountKind | undefined {
  if (input.unavailable?.reason === 'notSignedIn' && input.unavailable.account !== undefined) {
    return input.unavailable.account
  }
  const details = input.launchDetails
  const launchAccount =
    typeof details === 'object' && details !== null && 'account' in details
      ? accountKind(details.account)
      : undefined
  if (launchAccount !== undefined) {
    return launchAccount
  }
  const current = currentFailure(input.items, input.submissions ?? [])
  return (current?.kind === 'notSignedIn' ? current.account : undefined) ?? input.kickoff?.account
}

function accountKind(value: unknown): AgentSessionAccountKind | undefined {
  return value === 'managed' || value === 'system' ? value : undefined
}

const AGY_SIGNED_OUT: AgentSessionUnavailable = { reason: 'notSignedIn', account: 'system' }

/** Before a chat on agy's own login sends anything, the host's known answer that agy is signed out
 *  says so, as a send refused for it would; once a message was sent, its own outcome says. */
export function nativeChatAgySignedOutBeforeSend(
  agySignedOut: boolean | undefined,
  submissions: readonly unknown[] | undefined
): AgentSessionUnavailable | null {
  return agySignedOut === true && (submissions?.length ?? 0) === 0 ? AGY_SIGNED_OUT : null
}

type HostManagedAccounts = {
  claude: Pick<ClaudeRateLimitAccountsState, 'activeAccountId' | 'activeAccountIdsByRuntime'>
  codex: Pick<CodexRateLimitAccountsState, 'activeAccountId' | 'activeAccountIdsByRuntime'>
}

/** Managed account id that sign-in targets for Claude/Codex on the chat's host, or null. A server's
 *  selection comes from its own account list; this device's from its settings. */
export function activeManagedSignInAccountId(
  settings: GlobalSettings | null | undefined,
  input: {
    agent: string
    account: AgentSessionAccountKind | undefined
    target: RuntimeClientTarget
  },
  host?: HostManagedAccounts | null
): string | null {
  const selection =
    input.target.kind === 'local'
      ? settings && {
          claude: {
            activeAccountId: settings.activeClaudeManagedAccountId ?? null,
            activeAccountIdsByRuntime: settings.activeClaudeManagedAccountIdsByRuntime
          },
          codex: {
            activeAccountId: settings.activeCodexManagedAccountId ?? null,
            activeAccountIdsByRuntime: settings.activeCodexManagedAccountIdsByRuntime
          }
        }
      : host
  if (!selection) {
    return null
  }
  if (input.agent === 'claude' && input.account !== 'system') {
    return (
      selection.claude.activeAccountIdsByRuntime?.host ?? selection.claude.activeAccountId ?? null
    )
  }
  return input.agent === 'codex' && input.account === 'managed'
    ? (selection.codex.activeAccountIdsByRuntime?.host ?? selection.codex.activeAccountId ?? null)
    : null
}

/** The saved account a failed turn ran on, while it is still one of this computer's accounts. */
export function launchedManagedSignInAccountId(
  settings: GlobalSettings | null | undefined,
  agent: 'claude' | 'codex',
  launchedAccountId: string | null
): string | null {
  const accounts =
    agent === 'codex' ? settings?.codexManagedAccounts : settings?.claudeManagedAccounts
  return accounts?.some((account) => account.id === launchedAccountId) ? launchedAccountId : null
}

/** Display label for the saved account that sign-in targets (Claude/Codex/Antigravity); a server's
 *  Claude/Codex names come from its own account list. */
export function activeSignInAccountLabel(
  state: {
    settings: GlobalSettings | null | undefined
    rateLimits: {
      antigravityTarget?: RateLimitRuntimeTarget
      antigravityAccounts?: readonly AntigravityAccountUsage[]
    }
  },
  input: { agent: string; target: RuntimeClientTarget },
  accountId: string | null,
  host?: {
    claude: Pick<ClaudeRateLimitAccountsState, 'accounts'>
    codex: Pick<CodexRateLimitAccountsState, 'accounts'>
  } | null
): string | undefined {
  if (input.target.kind !== 'local') {
    const accounts = input.agent === 'codex' ? host?.codex.accounts : host?.claude.accounts
    const account = accountId ? accounts?.find((a) => a.id === accountId) : undefined
    return account ? getManagedAccountInlineLabel(account) || undefined : undefined
  }
  if (input.agent === 'antigravity') {
    if (state.rateLimits.antigravityTarget?.runtime === 'wsl') {
      return undefined
    }
    const accounts = state.rateLimits.antigravityAccounts ?? []
    const active = accounts.find((a) => a.selected) ?? accounts.find((a) => a.active)
    return active ? getOptionalEmailAccountInlineLabel(active, '') || undefined : undefined
  }
  const { settings } = state
  if (!settings || !accountId) {
    return undefined
  }
  const provider = input.agent === 'codex' ? 'codex' : 'claude'
  const accounts =
    provider === 'codex' ? settings.codexManagedAccounts : settings.claudeManagedAccounts
  return (
    getManagedAccountDisplayName(settings.managedAccountDisplayNames, provider, accountId) ??
    accounts.find((a) => a.id === accountId)?.email
  )
}
