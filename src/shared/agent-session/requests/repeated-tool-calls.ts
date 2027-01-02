// Notice an agent making the same tool call over and over, to tell a person without stopping it.

export const REPEATED_TOOL_CALL_ALERT_AT = 20

/** Tools meant to be called again while something runs: background output reads and waits on
 *  helpers or monitors. Lowercased names across providers. */
const POLLING_TOOLS: ReadonlySet<string> = new Set([
  // Claude: a backgrounded shell's output, a background task's output, a monitor.
  'bashoutput',
  'taskoutput',
  'monitor',
  // Codex: waiting on helper agents, and reading a running command's output.
  'wait_agent',
  'write_stdin'
])

export function isPollingToolName(name: string): boolean {
  return POLLING_TOOLS.has(name.toLowerCase())
}

/** One sighting of a tool-call row: hashes only, never the call's arguments or output. */
export type RepeatedToolCallSighting = {
  /** The row's journal key hash; a revision of a call repeats it. */
  item: string
  /** The turn the row belongs to; a new one starts over. */
  turn: string
  polling: boolean
  /** Hash of the tool's name and normalized arguments. */
  call: string
  /** The output's digest, once the call has one. */
  output?: string
}

type Streak = { call: string; output: string | undefined; count: number }

export type RepeatedToolCallLane = {
  turn: string
  item: string
  /** Rows seen lately, so a late revision of an earlier parallel call is not counted again. */
  recent: readonly string[]
  /** The streak before `item`, so its revisions recount from there. */
  before: Streak | null
  now: Streak | null
  alerted: boolean
}

const RECENT_ROWS = 8

/** The lane after one sighting, and whether this sighting is the one to tell a person about. */
export function observeRepeatedToolCall(
  lane: RepeatedToolCallLane | undefined,
  seen: RepeatedToolCallSighting
): { lane: RepeatedToolCallLane | undefined; alert: boolean } {
  const current = lane?.turn === seen.turn ? lane : undefined
  if (current && current.item !== seen.item && current.recent.includes(seen.item)) {
    return { lane: current, alert: false }
  }
  const before = current ? (current.item === seen.item ? current.before : current.now) : null
  const repeats =
    before !== null &&
    before.call === seen.call &&
    (before.output === undefined || seen.output === undefined || before.output === seen.output)
  const now: Streak | null = seen.polling
    ? null
    : { call: seen.call, output: seen.output, count: repeats ? before.count + 1 : 1 }
  const reached = (now?.count ?? 0) >= REPEATED_TOOL_CALL_ALERT_AT
  const alerted = reached && current?.alerted === true
  const recent =
    current?.item === seen.item
      ? current.recent
      : [seen.item, ...(current?.recent ?? [])].slice(0, RECENT_ROWS)
  return {
    lane: { turn: seen.turn, item: seen.item, recent, before, now, alerted: reached },
    alert: reached && !alerted
  }
}
