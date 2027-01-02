// `orca automations check-event`: whether a saved automation's rules, or --on rules, take an event
// from a file, asked of the host's own matchers. It starts no run and records nothing.
import { open } from 'node:fs/promises'
import type { CommandHandler } from '../dispatch/dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../arguments/flags'
import { resolveCallerFilePath } from '../arguments/caller-file-path'
import { decodeInputText, unreadableInputError } from '../arguments/flag-or-stdin-payload'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import { isMethodUnknown } from '#shared/older-versions/hosts-before'
import {
  CheckedEvent,
  MAX_CHECK_EVENT_FILE_BYTES,
  type AutomationEventCheckResult,
  type TriggerFilterMiss
} from '#shared/rpc-contract/automations/automation-event-check'
import { getEventTriggersFlag } from './automation-event-triggers-cli'
import { formatAutomationEventTrigger } from './automation-event-trigger-spec'

/** The exit code when no rule takes the event; 0 is a match and 1 any error. */
const NO_MATCH_EXIT_CODE = 2

const invalid = (message: string) => new RuntimeClientError('invalid_argument', message)
const tooLarge = (source: string) =>
  invalid(`${source} is larger than ${MAX_CHECK_EVENT_FILE_BYTES / 1024} KB; keep only the event.`)

async function readCapped(chunks: AsyncIterable<Buffer | string>, source: string) {
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of chunks) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += part.length
    if (size > MAX_CHECK_EVENT_FILE_BYTES) {
      throw tooLarge(source)
    }
    parts.push(part)
  }
  return decodeInputText(Buffer.concat(parts), source)
}

async function readEventText(path: string, cwd: string): Promise<string> {
  if (path === '-') {
    if (process.stdin.isTTY) {
      throw invalid('--event - reads the event from stdin, but stdin is a terminal.')
    }
    return await readCapped(process.stdin, 'stdin')
  }
  const resolved = resolveCallerFilePath(path, cwd)
  const file = await open(resolved).catch((error: unknown) => {
    throw unreadableInputError(resolved, error)
  })
  try {
    return await readCapped(file.createReadStream({ autoClose: false }), resolved)
  } finally {
    await file.close()
  }
}

// Only where the parser stopped: its own message can quote the file.
function parseEvent(text: string, source: string): CheckedEvent {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    const where = String(error).match(/position \d+( \(line \d+ column \d+\))?/)?.[0]
    throw invalid(`${source} is not valid JSON${where ? ` (at ${where})` : ''}.`)
  }
  const parsed = CheckedEvent.safeParse(raw)
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'the event'}: ${issue.message}`
    )
    throw invalid(`${source} is not an event this command reads. ${problems.join('; ')}`)
  }
  return parsed.data
}

const shownValue = (value: TriggerFilterMiss['expected']): string =>
  value === null
    ? '(none)'
    : typeof value === 'string'
      ? JSON.stringify(value)
      : `[${value.map((each) => JSON.stringify(each)).join(', ')}]`

function formatCheck(result: AutomationEventCheckResult): string {
  const lines = [result.matched ? 'match' : 'no match']
  for (const entry of result.rules) {
    const rule = formatAutomationEventTrigger(entry.rule)
    if (!entry.checked) {
      lines.push(`  not checked  ${rule}: ${entry.reason}`)
      continue
    }
    lines.push(`  ${entry.matched ? 'match' : 'no match'}  ${rule}`)
    for (const miss of entry.misses) {
      const why = miss.why ? ` (${miss.why})` : ''
      lines.push(
        `    ${miss.filter}= expected ${shownValue(miss.expected)}, event has ${shownValue(miss.actual)}${why}`
      )
    }
  }
  return lines.join('\n')
}

export const AUTOMATION_CHECK_EVENT_HANDLERS: Record<string, CommandHandler> = {
  'automations check-event': async ({ flags, client, cwd, json }) => {
    const automationId = getOptionalStringFlag(flags, 'id')
    const on = getEventTriggersFlag(flags)
    if ((automationId === undefined) === (on === undefined)) {
      throw invalid('Name an automation id or give --on rules, not both.')
    }
    if (on?.length === 0) {
      throw invalid('--on none has no rule to check.')
    }
    const path = getRequiredStringFlag(flags, 'event')
    const source = path === '-' ? 'stdin' : path
    const event = parseEvent(await readEventText(path, cwd), source)
    const response = await client
      .call('automation.checkEvent', { ...(automationId ? { automationId } : { on }), event })
      .catch((error: unknown) => {
        if (isMethodUnknown(error)) {
          throw new RuntimeClientError(
            'incompatible_runtime',
            "This host's Orca is too old to check an event against an automation. Update Orca on that host."
          )
        }
        throw error
      })
    printResult(response, json, formatCheck)
    if (!response.result.matched) {
      process.exitCode = NO_MATCH_EXIT_CODE
    }
  }
}
