// Bring a converted agent's own login file and Orca's copies into agreement. The file the agent
// wrote since Orca last touched it is its newest login: it is saved into the account it signs in
// as, and a login of another account never overwrites the selected one's copy.
import { randomUUID } from 'node:crypto'
import { storedLoginFile, type AgentLoginEntry } from './agent-login-catalog'
import { capturedClaudeAccount } from './agent-login-claude-account'
import {
  isSameAgentLogin,
  readAgentLoginIdentity,
  type AgentLoginIdentity
} from './agent-login-identity'
import { liveLoginDigest, saveLiveLogin } from './agent-login-live-file'
import { placeConvertedLogin } from './agent-login-placement'
import { withRecord, type AgentLoginSlotService } from './agent-login-slot-service'
import type { AgentLoginStateFile } from './agent-login-state-file'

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

/** Inside a mutation and the agent's lock. A link an older version left is no plain file: its
 *  target already holds what the agent wrote, and the next switch replaces it. */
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
  const configFile = await adapter.claudeConfigFile?.(service.deps.env())
  const captured = await capturedClaudeAccount(configFile)
  const kept = { ...record, liveDigest: live, ...captured.record }
  if ((await liveLoginDigest(active.loginFile)) === live) {
    return withRecord(state, agent, kept)
  }
  // Claude names the person only in its config: unless that changed since Orca last wrote or saw
  // it (Claude signed in again), it still names whoever Orca selected.
  const renamed =
    !configFile ||
    (record.liveAccountDigest !== undefined &&
      record.liveAccountDigest !== captured.record.liveAccountDigest)
  const who = await readAgentLoginIdentity(adapter.identity, loginPath, configFile)
  if (!renamed || !namesAnotherAccount(who, await entryIdentity(service, state, agent, active))) {
    await saveLiveLogin(loginPath, active.loginFile)
    return withRecord(state, agent, kept)
  }
  // Signed in as someone else: kept as that account (merged into it when saved), now selected.
  const id = randomUUID()
  await saveLiveLogin(loginPath, storedLoginFile(service.deps.root, agent, id, loginPath))
  const next = withRecord(state, agent, {
    ...kept,
    activeLoginId: id,
    switchedAt: Date.now(),
    logins: [...record.logins, { id, label: '', source: 'added', ...captured.login }]
  })
  return placeConvertedLogin(service, next, agent, id, who)
}
