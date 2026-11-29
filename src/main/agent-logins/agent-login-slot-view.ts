// What clients show: every agent Orca can switch, converted or not, with its logins and usage.
import type {
  AgentLoginSlotView,
  AgentLoginSlotsState
} from '../../shared/agent-logins/agent-login-slot-types'
import type { AgentLoginAdapter } from './agent-login-adapters'
import { earliestAgentLoginReset } from './agent-login-catalog'
import type { AgentLoginSlotService } from './agent-login-slot-service'
import { emptyAgentLoginRecord, type AgentLoginStateFile } from './agent-login-state-file'

async function slotView(
  service: AgentLoginSlotService,
  adapter: AgentLoginAdapter,
  state: AgentLoginStateFile
): Promise<AgentLoginSlotView> {
  const record = state.agents[adapter.agent] ?? emptyAgentLoginRecord()
  const unsupported = adapter.unsupported?.(service.deps.platform)
  const logins = record.adopted
    ? (await service.entries(adapter.agent, state)).map(
        ({ loginFile: _file, identityFile: _identity, identity: _who, ...view }) => view
      )
    : []
  const allExhausted = logins.length > 0 && logins.every((login) => 'exhaustedUntil' in login)
  return {
    agent: adapter.agent,
    name: adapter.name,
    loginPath: service.loginPath(adapter.agent, state),
    ...(unsupported ? { unsupported } : {}),
    reach: adapter.reach,
    adopted: record.adopted,
    autoSwitch: record.autoSwitch,
    activeLoginId: record.adopted ? record.activeLoginId : null,
    logins,
    ...(allExhausted ? { allExhaustedUntil: earliestAgentLoginReset(logins) } : {}),
    ...(state.custom.some((entry) => entry.agent === adapter.agent)
      ? { custom: true as const }
      : {})
  }
}

export async function agentLoginSlotsView(
  service: AgentLoginSlotService
): Promise<AgentLoginSlotsState> {
  const state = service.read()
  return {
    slots: await Promise.all(
      service.adapters(state).map((adapter) => slotView(service, adapter, state))
    )
  }
}
