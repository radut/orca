// What waits on the owner, one host at a time, and the oldest-first order "Next that needs you" walks.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'

export const NEEDS_YOU_KINDS = ['agent', 'item', 'access'] as const
export type NeedsYouKind = (typeof NEEDS_YOU_KINDS)[number]

const MAX_TEXT = 300

/** One thing on one host waiting on the owner. `key` is unique on that host. */
export const NeedsYouHostEntrySchema = lazyZodSchema(() =>
  z.object({
    key: z.string().min(1).max(512),
    kind: z.enum(NEEDS_YOU_KINDS),
    /** When it started waiting; the queue walks oldest first. */
    since: z.number(),
    title: z.string().max(MAX_TEXT),
    /** agent: `waiting` (a question) or `blocked` (a permission prompt or approval). */
    state: z.enum(['waiting', 'blocked']).optional(),
    agentType: z.string().max(128).optional(),
    /** The workspace to open: the agent's, or the bot's home for an item or access request. */
    worktreeId: z.string().max(1024).optional(),
    paneKey: z.string().max(1024).optional(),
    terminalHandle: z.string().max(1024).optional(),
    botId: z.string().max(128).optional(),
    botName: z.string().max(MAX_TEXT).optional(),
    itemUid: z.string().max(256).optional(),
    itemNumber: z.number().optional(),
    accessRequestId: z.string().max(128).optional()
  })
)
export type NeedsYouHostEntry = z.infer<typeof NeedsYouHostEntrySchema>

export const NeedsYouListResultSchema = lazyZodSchema(() =>
  z.object({ entries: z.array(NeedsYouHostEntrySchema).max(2000) })
)
export type NeedsYouListResult = z.infer<typeof NeedsYouListResultSchema>

type Queued = { key: string; since: number }

/** Oldest first; equal ages keep a stable order by key. */
export function orderNeedsYou<T extends Queued>(entries: readonly T[]): T[] {
  return [...entries].sort(
    (a, b) => a.since - b.since || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
  )
}

/**
 * The entry after `currentKey` in age order, wrapping to the oldest; the oldest when nothing is current or the
 * current one stopped waiting. Null when nothing waits.
 */
export function nextNeedsYou<T extends Queued>(
  entries: readonly T[],
  currentKey: string | null
): T | null {
  const ordered = orderNeedsYou(entries)
  if (ordered.length === 0) {
    return null
  }
  const at = currentKey === null ? -1 : ordered.findIndex((entry) => entry.key === currentKey)
  return ordered[(at + 1) % ordered.length]!
}
