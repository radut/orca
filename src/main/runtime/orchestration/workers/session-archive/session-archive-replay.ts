import { readFile } from 'node:fs/promises'

// A fresh agent reads this as part of its Task; enough for the thread, not the whole history.
const REPLAY_MAX_CHARS = 24_000
const MESSAGE_MAX_CHARS = 2_000

type ReplayLine = { role: 'user' | 'assistant'; text: string }

/**
 * The conversation so far, as plain lines, for a fresh agent when the archived one cannot resume
 * natively. Reads Claude transcripts (`message.content`) and Codex rollouts (`payload.content`);
 * tool calls and results are left out, the work itself is in the restored worktree.
 */
export async function transcriptReplay(transcriptPath: string): Promise<string> {
  const raw = await readFile(transcriptPath, 'utf8').catch(() => '')
  const lines = raw.split('\n').flatMap((line) => {
    const parsed = parseLine(line)
    return parsed ? [parsed] : []
  })
  const kept: string[] = []
  let size = 0
  for (const line of lines.toReversed()) {
    const text =
      line.text.length > MESSAGE_MAX_CHARS ? `${line.text.slice(0, MESSAGE_MAX_CHARS)}…` : line.text
    const entry = `${line.role === 'user' ? 'User' : 'You'}: ${text}`
    if (size + entry.length > REPLAY_MAX_CHARS) {
      break
    }
    kept.push(entry)
    size += entry.length
  }
  return kept.toReversed().join('\n\n')
}

function parseLine(line: string): ReplayLine | null {
  if (!line.trim()) {
    return null
  }
  let value: unknown
  try {
    value = JSON.parse(line)
  } catch {
    return null
  }
  const holder = field(value, 'message') ?? field(value, 'payload')
  const role = field(holder, 'role')
  if (role !== 'user' && role !== 'assistant') {
    return null
  }
  const text = contentText(field(holder, 'content')).trim()
  return text ? { role, text } : null
}

function contentText(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  if (!Array.isArray(content)) {
    return ''
  }
  return content
    .map((part) => {
      const type = field(part, 'type')
      const text = field(part, 'text')
      return (type === 'text' || type === 'input_text' || type === 'output_text') &&
        typeof text === 'string'
        ? text
        : ''
    })
    .filter(Boolean)
    .join('\n')
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && key in value
    ? Reflect.get(value, key)
    : undefined
}
