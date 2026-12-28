import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { SessionId } from './structured-agent-session-identifiers'

/** Recheck the latest Orca-interrupted turn before continuing; stale or repeated clicks send nothing. */
export const ContinueInterruptedParams = lazyZodSchema(() =>
  z.object({ sessionId: SessionId, turnItemId: z.string().min(1).max(1024) }).strict()
)

/** One try now to bring back a chat whose agent is down; joins a try already running. */
export const ResurrectParams = lazyZodSchema(() => z.object({ sessionId: SessionId }).strict())
