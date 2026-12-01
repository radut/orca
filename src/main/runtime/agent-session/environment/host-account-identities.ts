import { createHash } from 'node:crypto'
import type {
  HostAccountIdentities,
  HostAccountIdentity
} from '../../../../shared/agent-accounts/host-account-identities'
import type { AccountsSnapshot } from './runtime-account-controller'
import {
  claudeStateFile,
  readClaudeFolderLogin
} from '../../../claude-accounts/sign-in/claude-account-folder'

function email(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase()
  return trimmed ? trimmed : null
}

function identity(
  agent: HostAccountIdentity['agent'],
  address: string,
  source: HostAccountIdentity['source'],
  selected: boolean
): HostAccountIdentity {
  const key = createHash('sha256').update(`orca-host-login\n${agent}\n${address}`).digest('hex')
  return { agent, key, source, selected }
}

/** The plain `claude login` of this host; the account list reads it only beside managed accounts. */
function systemClaudeEmail(): string | null {
  const configDir = process.env.CLAUDE_CONFIG_DIR?.trim() || undefined
  return readClaudeFolderLogin(claudeStateFile(configDir), 5_000)?.email ?? null
}

/** The logins this host's agents run on, as keys only: no email, id, token or path leaves it. */
export function hostAccountIdentities(
  snapshot: AccountsSnapshot,
  readSystemClaude: () => string | null = systemClaudeEmail
): HostAccountIdentities {
  const identities: HostAccountIdentity[] = []
  const claudeSelected = snapshot.claude.activeAccountIdsByRuntime
    ? snapshot.claude.activeAccountIdsByRuntime.host
    : snapshot.claude.activeAccountId
  for (const account of snapshot.claude.accounts) {
    const address = email(account.email)
    if (address) {
      identities.push(identity('claude', address, 'managed', account.id === claudeSelected))
    }
  }
  // A host with no Orca-managed Claude account still runs on its own `claude login`.
  const claudeSystem = email(
    snapshot.claude.systemDefaultEmail ??
      (snapshot.claude.accounts.length === 0 ? readSystemClaude() : null)
  )
  if (claudeSystem) {
    identities.push(identity('claude', claudeSystem, 'system', claudeSelected === null))
  }
  const codexSelected = snapshot.codex.activeAccountIdsByRuntime
    ? snapshot.codex.activeAccountIdsByRuntime.host
    : snapshot.codex.activeAccountId
  for (const account of snapshot.codex.accounts) {
    const address = email(account.email)
    if (address) {
      identities.push(identity('codex', address, 'managed', account.id === codexSelected))
    }
  }
  const codexSystem = snapshot.codex.systemDefault
  const codexSystemEmail = codexSystem?.authKind === 'oauth' ? email(codexSystem.email) : null
  if (codexSystemEmail) {
    identities.push(identity('codex', codexSystemEmail, 'system', codexSelected === null))
  }
  return { identities }
}
