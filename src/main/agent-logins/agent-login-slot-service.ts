// Convert an agent's default login file into a link, switch it between logins, and convert back.
import { join } from 'node:path'
import type { RateLimitState } from '../../shared/agent-usage/rate-limits/rate-limit-types'
import {
  AGENT_LOGIN_ADAPTERS,
  customAgentLoginAdapter,
  type AgentLoginAdapter
} from './agent-login-adapters'
import {
  agentLoginEntries,
  type AgentLoginAccount,
  type AgentLoginEntry
} from './agent-login-catalog'
import {
  agentLoginLinkState,
  pointAgentLoginAt,
  reconcileAgentLogin,
  withAgentLoginLock
} from './agent-login-link'
import {
  emptyAgentLoginRecord,
  readAgentLoginState,
  writeAgentLoginState,
  type AgentLoginRecord,
  type AgentLoginStateFile
} from './agent-login-state-file'
import { agentLoginReadings, type AgentLoginReading } from './agent-login-usage'

export type AgentLoginSwitchReason = 'manual' | 'auto' | 'convert'

export type AgentLoginSlotDeps = {
  root: string
  env: () => NodeJS.ProcessEnv
  platform: NodeJS.Platform
  accounts: (agent: string) => Promise<AgentLoginAccount[]>
  /** The saved account new launches use now; Convert keeps the person on it. */
  selectedAccountId: (agent: string) => string | null
  /** Route new launches through the default path (no per-account home) once converted. */
  selectSystemDefault: (agent: string) => Promise<void>
  rateLimits: () => Promise<RateLimitState> | null
  /** After the link moved: carry the login's identity, refresh usage, move idle chats. */
  afterSwitch: (args: {
    agent: string
    adapter: AgentLoginAdapter
    from: AgentLoginEntry | undefined
    to: AgentLoginEntry
    reason: AgentLoginSwitchReason
  }) => Promise<Record<string, unknown> | undefined>
}

export class AgentLoginSlotService {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly listeners = new Set<() => void>()
  readonly statePath: string
  private cached: AgentLoginStateFile = { version: 1, agents: {}, custom: [] }

  constructor(readonly deps: AgentLoginSlotDeps) {
    this.statePath = join(deps.root, 'state.json')
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** The record on disk, which another Orca process on this host may have changed. */
  async read(): Promise<AgentLoginStateFile> {
    this.cached = await readAgentLoginState(this.statePath)
    return this.cached
  }

  /** The record as last read or written here, for callers that can't wait. */
  current(): AgentLoginStateFile {
    return this.cached
  }

  async isAdopted(agent: string): Promise<boolean> {
    return (await this.read()).agents[agent]?.adopted === true
  }

  async save(state: AgentLoginStateFile): Promise<void> {
    await writeAgentLoginState(this.statePath, state)
    this.cached = state
  }

  adapters(state = this.cached): AgentLoginAdapter[] {
    return [...AGENT_LOGIN_ADAPTERS, ...state.custom.map(customAgentLoginAdapter)]
  }

  adapter(agent: string, state = this.cached): AgentLoginAdapter {
    const adapter = this.adapters(state).find((candidate) => candidate.agent === agent)
    if (!adapter) {
      throw new Error(`Orca can't change the account of ${agent}.`)
    }
    return adapter
  }

  async entries(
    agent: string,
    known?: AgentLoginStateFile,
    options: { usage: boolean } = { usage: true }
  ): Promise<AgentLoginEntry[]> {
    const state = known ?? (await this.read())
    const adapter = this.adapter(agent, state)
    const record = state.agents[agent] ?? emptyAgentLoginRecord()
    let readings = new Map<string, AgentLoginReading>()
    if (adapter.usage && options.usage) {
      const limits = await this.deps.rateLimits()
      readings = limits
        ? agentLoginReadings(limits, adapter.usage, record.activeLoginId, record.switchedAt)
        : readings
    }
    return agentLoginEntries({
      root: this.deps.root,
      agent,
      loginPath: adapter.loginPath(this.deps.env()),
      record,
      accounts: await this.deps.accounts(agent),
      readings,
      now: Date.now()
    })
  }

  /** One mutation at a time here, and across processes through the state lock. Listeners hear
   *  only a change of the record, so a check that changes nothing stays quiet. */
  mutate<T>(
    run: (state: AgentLoginStateFile) => Promise<{ state?: AgentLoginStateFile; result: T }>
  ): Promise<T> {
    let changed = false
    const next = this.queue.then(() =>
      withAgentLoginLock(join(this.deps.root, '.state.lock'), async () => {
        const before = await this.read()
        const outcome = await run(before)
        if (outcome.state) {
          await this.save(outcome.state)
        }
        const after = outcome.state ?? (await this.read())
        changed = JSON.stringify(after) !== JSON.stringify(before)
        return outcome.result
      })
    )
    this.queue = next.catch(() => undefined)
    return next.finally(() => {
      if (changed) {
        for (const listener of this.listeners) {
          listener()
        }
      }
    })
  }

  switchTo(
    agent: string,
    loginId: string,
    reason: AgentLoginSwitchReason = 'manual'
  ): Promise<void> {
    return this.mutate(async (state) => {
      if (!state.agents[agent]?.adopted) {
        throw new Error('Convert this agent before changing its account.')
      }
      return { state: await this.switchNow(state, agent, loginId, reason), result: undefined }
    })
  }

  loginPath(agent: string, state = this.cached): string {
    return this.adapter(agent, state).loginPath(this.deps.env())
  }

  /** Inside a mutation: save what the agent wrote, link the new login, record it. */
  async switchNow(
    state: AgentLoginStateFile,
    agent: string,
    loginId: string,
    reason: AgentLoginSwitchReason
  ): Promise<AgentLoginStateFile> {
    const adapter = this.adapter(agent, state)
    const record = state.agents[agent] ?? emptyAgentLoginRecord()
    const entries = await this.entries(agent, state)
    const to = entries.find((login) => login.id === loginId)
    if (!to) {
      throw new Error('That account is no longer on this host.')
    }
    const from = entries.find((login) => login.id === record.activeLoginId)
    const loginPath = adapter.loginPath(this.deps.env())
    await withAgentLoginLock(adapter.lockDir?.(loginPath) ?? null, async () => {
      if (from) {
        await reconcileAgentLogin(loginPath, from.loginFile)
      }
      await pointAgentLoginAt(loginPath, to.loginFile)
    })
    const fromIdentity = await this.deps.afterSwitch({ agent, adapter, from, to, reason })
    const logins = record.logins.map((login) =>
      login.id === from?.id && fromIdentity ? { ...login, identity: fromIdentity } : login
    )
    const next = withRecord(state, agent, {
      ...record,
      activeLoginId: to.id,
      switchedAt: Date.now(),
      logins
    })
    await this.save(next)
    return next
  }

  /** Save logins an agent wrote over its link and link the path again. */
  async reconcileAll(): Promise<void> {
    const state = await this.read()
    for (const [agent, record] of Object.entries(state.agents)) {
      if (!record.adopted) {
        continue
      }
      try {
        const adapter = this.adapter(agent, state)
        const loginPath = adapter.loginPath(this.deps.env())
        const active = (await this.entries(agent, state, { usage: false })).find(
          (login) => login.id === record.activeLoginId
        )
        if (active && (await agentLoginLinkState(loginPath, active.loginFile)) === 'detached') {
          await withAgentLoginLock(adapter.lockDir?.(loginPath) ?? null, () =>
            reconcileAgentLogin(loginPath, active.loginFile)
          )
        }
      } catch (error) {
        console.warn(`[agent-logins] Could not relink ${agent}'s login:`, error)
      }
    }
  }
}

export function withRecord(
  state: AgentLoginStateFile,
  agent: string,
  record: AgentLoginRecord
): AgentLoginStateFile {
  return { ...state, agents: { ...state.agents, [agent]: record } }
}
