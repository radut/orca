// Convert, convert back, and the person's edits to a converted agent's logins.
import { randomUUID } from 'node:crypto'
import { isAbsolute, join } from 'node:path'
import { rm } from 'node:fs/promises'
import { AGENT_LOGIN_ADAPTERS } from './agent-login-adapters'
import { storedLoginFile } from './agent-login-catalog'
import { capturedClaudeAccount } from './agent-login-claude-account'
import { linkTarget, saveLiveLogin, withAgentLoginLock } from './agent-login-live-file'
import { syncLiveLogin } from './agent-login-live-sync'
import { withRecord, type AgentLoginSlotService } from './agent-login-slot-service'
import { placeConvertedLogin, storedLoginIdentity } from './agent-login-placement'
import { emptyAgentLoginRecord, type AgentLoginRecord } from './agent-login-state-file'

/** The default file is copied into a stored login, so nothing logs out, and stays the agent's own
 *  plain file; a person already on a saved account is switched onto it by copy. */
export async function convertAgentLogins(
  service: AgentLoginSlotService,
  agent: string
): Promise<void> {
  await service.mutate(async (state) => {
    const adapter = service.adapter(agent, state)
    const unsupported = adapter.unsupported?.(service.deps.platform)
    if (unsupported) {
      throw new Error(
        `Account switching for ${adapter.name} isn't available here (${unsupported}).`
      )
    }
    if (state.agents[agent]?.adopted) {
      return { result: undefined }
    }
    const loginPath = service.loginPath(agent, state)
    const convertedId = randomUUID()
    const converted = storedLoginFile(service.deps.root, agent, convertedId, loginPath)
    if (await linkTarget(loginPath)) {
      throw new Error(`${loginPath} is already a link Orca didn't make; Orca leaves it alone.`)
    }
    const {
      liveDigest: _stale,
      liveAccountDigest: _named,
      ...previous
    } = state.agents[agent] ?? emptyAgentLoginRecord()
    const record: AgentLoginRecord = {
      ...previous,
      adopted: true,
      activeLoginId: convertedId,
      switchedAt: Date.now(),
      logins: [...previous.logins, { id: convertedId, label: '', source: 'added' }]
    }
    let next = withRecord(state, agent, record)
    const liveDigest = await withAgentLoginLock(adapter.lockDir?.(loginPath) ?? null, () =>
      saveLiveLogin(loginPath, converted)
    )
    if (liveDigest) {
      const captured = await capturedClaudeAccount(
        await adapter.claudeConfigFile?.(service.deps.env())
      )
      next = withRecord(next, agent, {
        ...record,
        liveDigest,
        ...captured.record,
        logins: record.logins.map((login) =>
          login.id === convertedId ? { ...login, ...captured.login } : login
        )
      })
      // The default login joins the accounts: merged into the saved one it signs in as, or named.
      const who = await storedLoginIdentity(service, next, agent, convertedId)
      next = await placeConvertedLogin(service, next, agent, convertedId, who)
    } else {
      // Never signed in: no empty row; a later sign-in at the default path becomes an account.
      next = withRecord(next, agent, { ...record, activeLoginId: null, logins: previous.logins })
    }
    await service.save(next)
    const selected = service.deps.selectedAccountId(agent)
    if (selected && selected !== next.agents[agent]?.activeLoginId) {
      next = await service.switchNow(next, agent, selected, 'convert')
    }
    return { state: next, result: undefined }
  })
  // New launches now take the default path, which holds the selected login. Outside the mutation: the
  // account service's own queue may be waiting on it.
  await service.deps.selectSystemDefault(agent)
}

/** The agent's file stays as it is; stored logins stay for later. */
export function revertAgentLogins(service: AgentLoginSlotService, agent: string): Promise<void> {
  return service.mutate(async (state) => {
    const record = state.agents[agent]
    if (!record?.adopted) {
      return { result: undefined }
    }
    const adapter = service.adapter(agent, state)
    const loginPath = service.loginPath(agent, state)
    // The agent's file is already its own plain file: keep what it wrote, then stop switching.
    const synced = await withAgentLoginLock(adapter.lockDir?.(loginPath) ?? null, () =>
      syncLiveLogin(service, state, agent)
    )
    const current = synced.agents[agent] ?? record
    return {
      state: withRecord(synced, agent, { ...current, adopted: false, autoSwitch: false }),
      result: undefined
    }
  })
}

async function assertAdopted(service: AgentLoginSlotService, agent: string): Promise<void> {
  if (!(await service.isAdopted(agent))) {
    throw new Error('Convert this agent first.')
  }
}

/** A new empty login, selected so the agent's own sign-in fills it. */
export async function addAgentLogin(
  service: AgentLoginSlotService,
  agent: string,
  label: string
): Promise<string> {
  await assertAdopted(service, agent)
  return service.mutate(async (state) => {
    const record = state.agents[agent] ?? emptyAgentLoginRecord()
    const id = randomUUID()
    const added = withRecord(state, agent, {
      ...record,
      logins: [...record.logins, { id, label, source: 'added' }]
    })
    return { state: await service.switchNow(added, agent, id, 'manual'), result: id }
  })
}

export async function removeAgentLogin(
  service: AgentLoginSlotService,
  agent: string,
  loginId: string
): Promise<void> {
  await assertAdopted(service, agent)
  return service.mutate(async (state) => {
    const record = state.agents[agent] ?? emptyAgentLoginRecord()
    if (record.activeLoginId === loginId) {
      throw new Error('Change to another account before removing this one.')
    }
    if (!record.logins.some((login) => login.id === loginId)) {
      throw new Error('Saved accounts are removed from their own account list.')
    }
    await rm(join(service.deps.root, agent, loginId), { recursive: true, force: true })
    return {
      state: withRecord(state, agent, {
        ...record,
        logins: record.logins.filter((login) => login.id !== loginId)
      }),
      result: undefined
    }
  })
}

export async function setAgentLoginAutoSwitch(
  service: AgentLoginSlotService,
  agent: string,
  enabled: boolean
): Promise<void> {
  await assertAdopted(service, agent)
  return service.mutate(async (state) => ({
    state: withRecord(state, agent, {
      ...(state.agents[agent] ?? emptyAgentLoginRecord()),
      autoSwitch: enabled
    }),
    result: undefined
  }))
}

/** An agent Orca has no built-in entry for, by the one file that holds its login. */
export function addCustomAgentLogin(
  service: AgentLoginSlotService,
  name: string,
  loginPath: string
): Promise<void> {
  if (!isAbsolute(loginPath)) {
    throw new Error('Choose the sign-in file by its full path.')
  }
  return service.mutate(async (state) => {
    const taken = [...AGENT_LOGIN_ADAPTERS, ...state.custom].some(
      (entry) => entry.name.toLowerCase() === name.toLowerCase()
    )
    if (taken) {
      throw new Error(`${name} is already listed.`)
    }
    const agent = `custom-${randomUUID().slice(0, 8)}`
    return {
      state: { ...state, custom: [...state.custom, { agent, name, loginPath }] },
      result: undefined
    }
  })
}

export function removeCustomAgentLogin(
  service: AgentLoginSlotService,
  agent: string
): Promise<void> {
  return service.mutate(async (state) => {
    if (state.agents[agent]?.adopted) {
      throw new Error('Convert this agent back before removing it.')
    }
    const { [agent]: _removed, ...agents } = state.agents
    return {
      state: { ...state, agents, custom: state.custom.filter((entry) => entry.agent !== agent) },
      result: undefined
    }
  })
}
