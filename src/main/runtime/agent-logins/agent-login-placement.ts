// Where a converted default login belongs: on the saved account it already signs in as, or as an
// account of its own named by its email. Older records kept it as an unnamed "original" row.
import { randomUUID } from 'node:crypto'
import { access, lstat, mkdir, readFile, rename, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { durableWriteTempPath, writeFileDurable } from '../../filesystem/durable-file-write'
import { storedLoginFile } from './agent-login-catalog'
import {
  isSameAgentLogin,
  readAgentLoginIdentity,
  type AgentLoginIdentity
} from './agent-login-identity'
import { capturedClaudeAccount } from './agent-login-claude-account'
import { saveLiveLogin, withAgentLoginLock } from './agent-login-live-file'
import { withRecord, type AgentLoginSlotService } from './agent-login-slot-service'
import {
  emptyAgentLoginRecord,
  type AgentLoginStateFile,
  type AgentLoginStoredLogin
} from './agent-login-state-file'

type Candidate = { id: string; loginFile: string; account: boolean; who: AgentLoginIdentity }

async function candidates(
  service: AgentLoginSlotService,
  state: AgentLoginStateFile,
  agent: string,
  exceptId: string
): Promise<Candidate[]> {
  const adapter = service.adapter(agent, state)
  const loginPath = service.loginPath(agent, state)
  const record = state.agents[agent] ?? emptyAgentLoginRecord()
  const accounts = await service.deps.accounts(agent)
  const saved = await Promise.all(
    accounts.map(async (account) => ({
      id: account.id,
      loginFile: account.loginFile,
      account: true,
      who: await readAgentLoginIdentity(
        adapter.identity,
        account.loginFile,
        account.claudeConfigFile
      )
    }))
  )
  const kept = record.logins
    .filter((login) => login.id !== exceptId)
    .map(async (login) => {
      const loginFile = storedLoginFile(service.deps.root, agent, login.id, loginPath)
      return {
        id: login.id,
        loginFile,
        account: false,
        who: {
          ...(await readAgentLoginIdentity(adapter.identity, loginFile)),
          ...(login.accountId ? { accountId: login.accountId } : {}),
          ...(login.organizationId ? { organizationId: login.organizationId } : {}),
          ...(login.email ? { email: login.email } : {})
        }
      }
    })
  return [...saved, ...(await Promise.all(kept))]
}

/** Merged or dropped logins move aside instead of being deleted, in case the match was wrong. */
async function retire(
  service: AgentLoginSlotService,
  agent: string,
  loginId: string
): Promise<void> {
  const dir = join(service.deps.root, agent, loginId)
  const aside = join(service.deps.root, agent, '.retired')
  await mkdir(aside, { recursive: true, mode: 0o700 })
  await rename(dir, join(aside, `${basename(dir)}-${randomUUID()}`)).catch((error: unknown) => {
    console.warn('[agent-logins] Could not archive an old account:', error)
  })
}

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

const mtime = (path: string): Promise<number> =>
  stat(path).then(
    (info) => info.mtimeMs,
    () => 0
  )

/** Inside a mutation: move stored login `loginId` (the converted default file) onto the saved
 *  account it signs in as, or keep it as a regular account named by its email. */
export async function placeConvertedLogin(
  service: AgentLoginSlotService,
  state: AgentLoginStateFile,
  agent: string,
  loginId: string,
  who: AgentLoginIdentity
): Promise<AgentLoginStateFile> {
  const record = state.agents[agent] ?? emptyAgentLoginRecord()
  const stored = record.logins.find((login) => login.id === loginId)
  if (!stored) {
    return state
  }
  const loginPath = service.loginPath(agent, state)
  const storedFile = storedLoginFile(service.deps.root, agent, loginId, loginPath)
  const all = await candidates(service, state, agent, loginId)
  const match = all.find((candidate) => isSameAgentLogin(who, candidate.who))
  if (!match) {
    const named = who.email ?? stored.email
    return withRecord(state, agent, {
      ...record,
      logins: record.logins.map((login): AgentLoginStoredLogin =>
        login.id === loginId
          ? {
              ...login,
              source: 'added',
              label: named ?? '',
              ...(who.accountId ? { accountId: who.accountId } : {}),
              ...(who.organizationId ? { organizationId: who.organizationId } : {}),
              ...(named ? { email: named } : { ordinal: all.length + 1 })
            }
          : login
      )
    })
  }
  const active = record.activeLoginId === loginId
  // Same account by name: its newer tokens are worth keeping. Same bytes: nothing to keep. The
  // agent's own file already holds these bytes, so it is left alone.
  const named = Boolean(who.accountId || who.email)
  if (named && (await mtime(storedFile)) > (await mtime(match.loginFile))) {
    const bytes = await readFile(storedFile).catch(() => null)
    if (bytes) {
      await writeFileDurable(durableWriteTempPath(match.loginFile), match.loginFile, bytes, 0o600)
    }
  }
  await retire(service, agent, loginId)
  const exhausted = stored.exhaustedUntil
  return withRecord(state, agent, {
    ...record,
    activeLoginId: active ? match.id : record.activeLoginId,
    ...(active ? { switchedAt: Date.now() } : {}),
    // A stored match takes the person Claude named with the newer login.
    logins: record.logins
      .filter((login) => login.id !== loginId)
      .map((login) =>
        login.id === match.id && stored.oauthAccount
          ? { ...login, oauthAccount: stored.oauthAccount }
          : login
      ),
    accountExhaustedUntil:
      match.account && exhausted !== undefined && exhausted !== null
        ? { ...record.accountExhaustedUntil, [match.id]: exhausted }
        : record.accountExhaustedUntil
  })
}

/** The identity of stored login `loginId`, read from its file (and Claude's default config). */
export async function storedLoginIdentity(
  service: AgentLoginSlotService,
  state: AgentLoginStateFile,
  agent: string,
  loginId: string
): Promise<AgentLoginIdentity> {
  const adapter = service.adapter(agent, state)
  const loginPath = service.loginPath(agent, state)
  return readAgentLoginIdentity(
    adapter.identity,
    storedLoginFile(service.deps.root, agent, loginId, loginPath),
    await adapter.claudeConfigFile?.(service.deps.env())
  )
}

/** Older records kept the converted default login as an unnamed "original" row: place it now. */
export async function placeOlderOriginals(service: AgentLoginSlotService): Promise<void> {
  await service.mutate(async (state) => {
    let next = state
    for (const [agent, record] of Object.entries(state.agents)) {
      const original = record.logins.find((login) => login.source === 'original')
      if (!record.adopted || !original) {
        continue
      }
      try {
        const file = storedLoginFile(
          service.deps.root,
          agent,
          original.id,
          service.loginPath(agent, next)
        )
        if (!(await exists(file))) {
          // Never signed in: nothing to keep, and the list shows accounts only.
          await retire(service, agent, original.id)
          const current = next.agents[agent] ?? record
          next = withRecord(next, agent, {
            ...current,
            activeLoginId: current.activeLoginId === original.id ? null : current.activeLoginId,
            logins: current.logins.filter((login) => login.id !== original.id)
          })
          continue
        }
        const who = await storedLoginIdentity(service, next, agent, original.id)
        next = await placeConvertedLogin(service, next, agent, original.id, who)
      } catch (error) {
        console.warn(`[agent-logins] Could not place ${agent}'s converted account:`, error)
      }
    }
    return next === state ? { result: undefined } : { state: next, result: undefined }
  })
}

/** A converted agent with no account selected that signed in at its default path: that sign-in
 *  is copied into an account (merged or named); the agent's file stays as it is. */
export async function claimDefaultSignIns(service: AgentLoginSlotService): Promise<void> {
  await service.mutate(async (state) => {
    let next = state
    for (const [agent, record] of Object.entries(state.agents)) {
      if (!record.adopted || record.activeLoginId !== null) {
        continue
      }
      try {
        const loginPath = service.loginPath(agent, next)
        const id = randomUUID()
        const file = storedLoginFile(service.deps.root, agent, id, loginPath)
        const adapter = service.adapter(agent, next)
        const liveDigest = await withAgentLoginLock(
          adapter.lockDir?.(loginPath) ?? null,
          async () => {
            const plain = await lstat(loginPath).catch(() => null)
            return plain?.isFile() ? saveLiveLogin(loginPath, file) : null
          }
        )
        if (!liveDigest) {
          continue
        }
        const current = next.agents[agent] ?? record
        const captured = await capturedClaudeAccount(
          await adapter.claudeConfigFile?.(service.deps.env())
        )
        next = withRecord(next, agent, {
          ...current,
          activeLoginId: id,
          switchedAt: Date.now(),
          liveDigest,
          ...captured.record,
          logins: [...current.logins, { id, label: '', source: 'added', ...captured.login }]
        })
        next = await placeConvertedLogin(
          service,
          next,
          agent,
          id,
          await storedLoginIdentity(service, next, agent, id)
        )
      } catch (error) {
        console.warn(`[agent-logins] Could not take ${agent}'s new sign-in:`, error)
      }
    }
    return next === state ? { result: undefined } : { state: next, result: undefined }
  })
}
