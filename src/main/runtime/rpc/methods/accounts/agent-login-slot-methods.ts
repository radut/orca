import { defineMethod } from '../../core'
import type { OrcadFeature } from '../../startup/orcad-readiness'
import { WORKER_LOGIN_METHODS } from './worker-login-methods'
import {
  AgentLoginAddParams,
  AgentLoginAutoSwitchParams,
  AgentLoginCustomAgentParams,
  AgentLoginSlotParams,
  AgentLoginSwitchParams
} from '../../../../../shared/rpc-contract/accounts/agent-login-slot-params'
import type { AgentLoginSlotsState } from '../../../../../shared/agent-logins/agent-login-slot-types'
import { getAgentLoginSlots } from '../../../../agent-logins/agent-login-slot-registry'
import type { AgentLoginSlotService } from '../../../../agent-logins/agent-login-slot-service'
import { agentLoginSlotsView } from '../../../../agent-logins/agent-login-slot-view'
import {
  addAgentLogin,
  addCustomAgentLogin,
  convertAgentLogins,
  removeAgentLogin,
  removeCustomAgentLogin,
  revertAgentLogins,
  setAgentLoginAutoSwitch
} from '../../../../agent-logins/agent-login-slot-edits'

// Each host converts and switches its own agents' login files; a paired client asks that host.
function slots(): AgentLoginSlotService {
  const service = getAgentLoginSlots()
  if (!service) {
    throw new Error('Account switching is not available on this host.')
  }
  return service
}

async function afterChange(
  run: (service: AgentLoginSlotService) => Promise<unknown>
): Promise<AgentLoginSlotsState> {
  const service = slots()
  await run(service)
  return agentLoginSlotsView(service)
}

const AGENT_LOGIN_SLOT_METHOD_DEFINITIONS = [
  defineMethod({
    name: 'accounts.loginSlots',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: null,
    handler: async () => agentLoginSlotsView(slots())
  }),
  defineMethod({
    name: 'accounts.loginSlotsConvert',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginSlotParams,
    handler: async ({ agent }) => afterChange((service) => convertAgentLogins(service, agent))
  }),
  defineMethod({
    name: 'accounts.loginSlotsRevert',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginSlotParams,
    handler: async ({ agent }) => afterChange((service) => revertAgentLogins(service, agent))
  }),
  defineMethod({
    name: 'accounts.loginSlotsSwitch',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginSwitchParams,
    handler: async ({ agent, loginId, forUsageLimit }) =>
      afterChange((service) =>
        service.switchTo(agent, loginId, forUsageLimit ? 'usage-limit' : 'manual')
      )
  }),
  defineMethod({
    name: 'accounts.loginSlotsAutoSwitch',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginAutoSwitchParams,
    handler: async ({ agent, enabled }) =>
      afterChange((service) => setAgentLoginAutoSwitch(service, agent, enabled))
  }),
  defineMethod({
    name: 'accounts.loginSlotsAdd',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginAddParams,
    handler: async ({ agent, label }) =>
      afterChange((service) => addAgentLogin(service, agent, label))
  }),
  defineMethod({
    name: 'accounts.loginSlotsRemove',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginSwitchParams,
    handler: async ({ agent, loginId }) =>
      afterChange((service) => removeAgentLogin(service, agent, loginId))
  }),
  defineMethod({
    name: 'accounts.loginSlotsAddAgent',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginCustomAgentParams,
    handler: async ({ name, loginPath }) =>
      afterChange((service) => addCustomAgentLogin(service, name, loginPath))
  }),
  defineMethod({
    name: 'accounts.loginSlotsRemoveAgent',
    permission: 'accounts-admin',
    share: 'not-shared',
    callers: { phone: 'paired-desktop', teammate: 'refused' },
    params: AgentLoginSlotParams,
    handler: async ({ agent }) => afterChange((service) => removeCustomAgentLogin(service, agent))
  }),
  // Worker logins ride here so accounts.ts stays under max-lines.
  ...WORKER_LOGIN_METHODS
]

// Gated like the rest of the account methods, which these sat beside.
export const AGENT_LOGIN_SLOT_METHODS = AGENT_LOGIN_SLOT_METHOD_DEFINITIONS.map((method) => ({
  ...method,
  requires: ['accounts'] satisfies OrcadFeature[]
}))
