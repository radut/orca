import { quoteCliCommandArgument } from '../arguments/shell-command-quote'
import type { NeedsYouHostEntry } from '../../shared/needs-you/needs-you-queue'

/** One entry as the CLI lists it: its host, and a key unique across hosts for `next --after`. */
export type NeedsYouCliEntry = NeedsYouHostEntry & {
  host: string
  /** The --environment that reaches its host; absent for this machine's own. */
  environment?: string
}

export type NeedsYouCliList = {
  entries: NeedsYouCliEntry[]
  /** Hosts that did not answer, or are too old to list what waits. */
  unreachable: string[]
}

export type NeedsYouCliNext = {
  next: NeedsYouCliEntry | null
  waiting: number
  focused?: boolean
  unreachable: string[]
}

function ageOf(since: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - since) / 60_000))
  if (minutes < 60) {
    return `${minutes}m`
  }
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`
}

function what(entry: NeedsYouCliEntry): string {
  switch (entry.kind) {
    case 'agent':
      return `${entry.agentType ?? 'agent'} ${entry.state === 'blocked' ? 'needs permission' : 'asks'}`
    case 'item':
      return `${entry.botName ?? 'bot'} item #${entry.itemNumber ?? '?'}`
    case 'access':
      return `${entry.botName ?? 'bot'} access request`
  }
}

export function formatNeedsYouEntry(entry: NeedsYouCliEntry, now = Date.now()): string {
  const title = entry.title ? `: ${entry.title}` : ''
  return `${ageOf(entry.since, now).padStart(4)}  ${entry.host}  ${what(entry)}${title}  [${entry.key}]`
}

function unreachableNote(hosts: readonly string[]): string {
  return hosts.length ? `\nNot checked: ${hosts.join(', ')}` : ''
}

export function formatNeedsYouList(result: NeedsYouCliList): string {
  if (result.entries.length === 0) {
    return `Nothing waiting.${unreachableNote(result.unreachable)}`
  }
  const now = Date.now()
  return (
    result.entries.map((entry) => formatNeedsYouEntry(entry, now)).join('\n') +
    unreachableNote(result.unreachable)
  )
}

export function formatNeedsYouNext(result: NeedsYouCliNext): string {
  if (!result.next) {
    return `Nothing waiting.${unreachableNote(result.unreachable)}`
  }
  const lines = [`Next (1 of ${result.waiting}): ${formatNeedsYouEntry(result.next).trim()}`]
  if (result.focused === false) {
    lines.push('Could not bring it up in the desktop app; open it there.')
  }
  if (result.next.kind === 'item' && result.next.itemNumber !== undefined) {
    const on = result.next.environment
      ? ` --environment ${quoteCliCommandArgument(result.next.environment)}`
      : ''
    lines.push(`Answer it: orca bot item show ${result.next.itemNumber}${on}`)
  }
  lines.push(`Then: orca needs-you next --after ${result.next.key}`)
  return lines.join('\n') + unreachableNote(result.unreachable)
}
