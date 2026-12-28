import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { SessionId } from './structured-agent-session-identifiers'

export const AgentSessionReloadSkillsParams = lazyZodSchema(() =>
  z.object({ sessionId: SessionId }).strict()
)
