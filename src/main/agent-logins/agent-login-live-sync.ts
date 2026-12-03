// Bring a converted agent's own login file and Orca's copies into agreement. The file the agent
// wrote since Orca last touched it is its newest login: it is saved into the account it signs in
// as, and a login of another account never overwrites the selected one's copy.
import { randomUUID } from 'node:crypto'
import { join, resolve, sep } from 'node:path'
import { storedLoginFile, type AgentLoginEntry } from './agent-login-catalog'
import {
  isSameAgentLogin,
  readAgentLoginIdentity,
  type AgentLoginIdentity
} from './agent-login-identity'
import {
  linkTarget,
  liveLoginDigest,
  replaceLoginLink,
  saveLiveLogin
} from './agent-login-live-file'
import { placeConvertedLogin } from './agent-login-placement'
import { withRecord, type AgentLoginSlotService } from './agent-login-slot-service'
import type { AgentLoginStateFile } from './agent-login-state-file'

/** Timestamped copies of the agent's file from before each time Orca replaced it. */
export const liveLoginBackupDir = (root: string, agent: string): string =>
  join(root, agent, '.live-backups')

/** A link into Orca's own store is one an older version made; any other link is the person's. */
export async function isOrcaLoginLink(root: string, path: string): Promise<boolean> {
  const target = await linkTarget(path)
  return target !== null && target.startsWith(resolve(root) + sep)
}

async function entryIdentity(
  service: AgentLoginSlotService,
  state: AgentLoginStateFile,
  agent: string,
  entry: AgentLoginEntry
): Promise<AgentLoginIdentity> {
  const adapter = service.adapter(agent, state)
  const stored = state.agents[agent]?.logins.find((login) => login.id === entry.id)
  if (!stored) {
    const account = (await service.deps.accounts(agent)).find((saved) => saved.id === entry.id)
    return readAgentLoginIdentity(adapter.identity, entry.loginFile, account?.claudeConfigFile)
  }
  return {
    ...(await readAgentLoginIdentity(adapter.identity, entry.loginFile)),
    ...(stored.accountId ? { accountId: stored.accountId } : {}),
    ...(stored.organizationId ? { organizationId: stored.organizationId } : {}),
    ...(stored.email ? { email: stored.email } : {})
  }
}

const names = (who: AgentLoginIdentity): boolean => Boolean(who.accountId || who.email)

/** Only an account the agent names can differ; an unnamed login's bytes change on every refresh. */
function namesAnotherAccount(live: AgentLoginIdentity, selected: AgentLoginIdentity): boolean {
  return names(live) && names(selected) && !isSameAgentLogin(live, selected)
}

/** Inside a mutation and the agent's lock. Older links become plain files first. */
export async function syncLiveLogin(
  service: AgentLoginSlotService,
  state: AgentLoginStateFile,
  agent: string
): Promise<AgentLoginStateFile> {
  const record = state.agents[agent]
  if (!record?.adopted) {
    return state
  }
  const adapter = service.adapter(agent, state)
  const loginPath = service.loginPath(agent, state)
  if (await isOrcaLoginLink(service.deps.root, loginPath)) {
    await replaceLoginLink(loginPath)
  }
  const live = await liveLoginDigest(loginPath)
  // Missing: the agent signed out; every copy stays. Unchanged: nothing new to keep.
  if (!live || live === record.liveDigest) {
    return state
  }
  const active = record.activeLoginId
    ? (await service.entries(agent, state, { usage: false })).find(
        (entry) => entry.id === record.activeLoginId
      )
    : undefined
  if (!active) {
    return state
  }
  if ((await liveLoginDigest(active.loginFile)) === live) {
    return withRecord(state, agent, { ...record, liveDigest: live })
  }
  const who = await readAgentLoginIdentity(
    adapter.identity,
    loginPath,
    await adapter.claudeConfigFile?.(service.deps.env())
  )
  if (!namesAnotherAccount(who, await entryIdentity(service, state, agent, active))) {
    await saveLiveLogin(loginPath, active.loginFile)
    return withRecord(state, agent, { ...record, liveDigest: live })
  }
  // Signed in as someone else: kept as that account (merged into it when saved), now selected.
  const id = randomUUID()
  await saveLiveLogin(loginPath, storedLoginFile(service.deps.root, agent, id, loginPath))
  const next = withRecord(state, agent, {
    ...record,
    activeLoginId: id,
    switchedAt: Date.now(),
    liveDigest: live,
    logins: [...record.logins, { id, label: '', source: 'added' }]
  })
  return placeConvertedLogin(service, next, agent, id, who)
}
