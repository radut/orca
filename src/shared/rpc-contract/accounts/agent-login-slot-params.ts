import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const agentName = () => z.string().trim().min(1).max(64)

export const AgentLoginSlotParams = lazyZodSchema(() => z.object({ agent: agentName() }))

export const AgentLoginSwitchParams = lazyZodSchema(() =>
  z.object({
    agent: agentName(),
    loginId: z.string().min(1).max(128),
    forUsageLimit: z.literal(true).optional()
  })
)

export const AgentLoginAutoSwitchParams = lazyZodSchema(() =>
  z.object({ agent: agentName(), enabled: z.boolean() })
)

export const AgentLoginAddParams = lazyZodSchema(() =>
  z.object({ agent: agentName(), label: z.string().trim().min(1).max(120) })
)

export const AgentLoginCustomAgentParams = lazyZodSchema(() =>
  z.object({
    name: z.string().trim().min(1).max(64),
    loginPath: z.string().trim().min(1).max(1024)
  })
)
