import type {
  HostAccountIdentities,
  HostAccountIdentity
} from '../../../../shared/agent-accounts/host-account-identities'
import type { AccountsSnapshot } from './runtime-account-controller'

function email(value: string | null | undefined): string | null {
  const trimmed = value?.trim().toLowerCase()
  return trimmed ? trimmed : null
}

/** The logins this host's agents run on, from its account snapshot; never a token or a path. */
export function hostAccountIdentities(snapshot: AccountsSnapshot): HostAccountIdentities {
  const identities: HostAccountIdentity[] = []
  const claudeSelected = snapshot.claude.activeAccountIdsByRuntime
    ? snapshot.claude.activeAccountIdsByRuntime.host
    : snapshot.claude.activeAccountId
  for (const account of snapshot.claude.accounts) {
    const address = email(account.email)
    if (address) {
      identities.push({
        agent: 'claude',
        email: address,
        providerAccountId: account.organizationUuid ?? null,
        source: 'managed',
        selected: account.id === claudeSelected
      })
    }
  }
  const claudeSystem = email(snapshot.claude.systemDefaultEmail)
  if (claudeSystem) {
    identities.push({
      agent: 'claude',
      email: claudeSystem,
      providerAccountId: snapshot.claude.systemDefaultOrganizationUuid ?? null,
      source: 'system',
      selected: claudeSelected === null
    })
  }
  const codexSelected = snapshot.codex.activeAccountIdsByRuntime
    ? snapshot.codex.activeAccountIdsByRuntime.host
    : snapshot.codex.activeAccountId
  for (const account of snapshot.codex.accounts) {
    const address = email(account.email)
    if (address) {
      identities.push({
        agent: 'codex',
        email: address,
        providerAccountId: account.providerAccountId ?? null,
        source: 'managed',
        selected: account.id === codexSelected
      })
    }
  }
  const codexSystem = snapshot.codex.systemDefault
  const codexSystemEmail = codexSystem?.authKind === 'oauth' ? email(codexSystem.email) : null
  if (codexSystemEmail) {
    identities.push({
      agent: 'codex',
      email: codexSystemEmail,
      providerAccountId: codexSystem?.providerAccountId ?? null,
      source: 'system',
      selected: codexSelected === null
    })
  }
  return { identities }
}
