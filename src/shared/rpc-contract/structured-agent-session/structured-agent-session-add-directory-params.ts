import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { AGENT_SESSION_ADD_DIRECTORY_PATH_MAX_LENGTH } from '../../agent-session/options/protocol/agent-session-add-directory'
import { SessionId } from './structured-agent-session-identifiers'

/** `path` is the text typed after `/add-dir`; the execution host resolves and checks it. */
export const AgentSessionAddDirectoryParams = lazyZodSchema(() =>
  z
    .object({
      sessionId: SessionId,
      path: z.string().min(1).max(AGENT_SESSION_ADD_DIRECTORY_PATH_MAX_LENGTH)
    })
    .strict()
)
