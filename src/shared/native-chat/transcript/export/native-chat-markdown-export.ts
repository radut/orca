// One Markdown rendering of a chat for desktop export, clipboard and the phone's share sheet.

import type {
  NativeChatBlock,
  NativeChatMessage,
  NativeChatSubagentEntry,
  NativeChatToolCallBlock,
  NativeChatToolResultBlock
} from '../../native-chat-types'
import { stripNoiseMessages } from '../messages/native-chat-noise'
import {
  isWordlessProviderFrameBlock,
  isWordlessProviderFrameMessage
} from '../notices/native-chat-provider-frame-summary'
import { withoutSubagentGroupTwins } from '../subagents/native-chat-subagent-summary'
import { subagentFallbackText } from '../subagents/native-chat-subagent-items'
import { isInlineDataUrl } from '../../attachments/native-chat-inline-data-url'
import { describeToolInput } from '../../tools/native-chat-tool-summary'
import {
  closeOpenMarkdownCodeFence,
  markdownCodeFenceFor
} from '../../../markdown/markdown-code-fence'
import { ellipsizeCodeUnits } from '../../../text/surrogate-safe-text-slice'

const MAX_TOOL_OUTPUT_LINES = 40
const MAX_TOOL_OUTPUT_CHARS = 4000
const MAX_TOOL_INPUT_CHARS = 120

export type NativeChatMarkdownCopy = {
  user: string
  assistant: string
  agent: string
  model: string
  date: string
  toolDone: string
  toolFailed: string
  toolNoResult: string
  imageOmitted: string
  linesOmitted: (count: number) => string
}

export const NATIVE_CHAT_MARKDOWN_ENGLISH_COPY: NativeChatMarkdownCopy = {
  user: 'User',
  assistant: 'Assistant',
  agent: 'Agent',
  model: 'Model',
  date: 'Date',
  toolDone: 'done',
  toolFailed: 'failed',
  toolNoResult: 'no result',
  imageOmitted: 'image omitted',
  linesOmitted: (count) => `… ${count} more lines`
}

export type NativeChatMarkdownSource = {
  title: string
  agentLabel: string
  messages: readonly NativeChatMessage[]
  copy?: NativeChatMarkdownCopy
}

export function nativeChatMarkdown(source: NativeChatMarkdownSource): string {
  const copy = source.copy ?? NATIVE_CHAT_MARKDOWN_ENGLISH_COPY
  const messages = stripNoiseMessages(source.messages).filter(
    (message) => !isWordlessProviderFrameMessage(message)
  )
  const results = pairToolResults(messages)
  const model = messages.findLast((message) => message.role === 'assistant' && message.model)?.model
  const startedAt = messages.find((message) => message.timestamp !== null)?.timestamp
  const header = [
    `# ${oneLine(source.title)}`,
    '',
    `- **${copy.agent}:** ${oneLine(source.agentLabel)}`,
    ...(model ? [`- **${copy.model}:** ${oneLine(model)}`] : []),
    ...(startedAt ? [`- **${copy.date}:** ${new Date(startedAt).toISOString()}`] : [])
  ].join('\n')
  const sections: string[] = [header]
  let speaker: 'user' | 'assistant' | null = null
  for (const message of messages) {
    const role =
      message.role === 'user'
        ? 'user'
        : message.role === 'assistant' || message.role === 'tool'
          ? 'assistant'
          : null
    if (!role) {
      continue
    }
    const parts = withoutSubagentGroupTwins(message.blocks)
      .map((block) => blockMarkdown(block, results, copy))
      .filter((part): part is string => part !== null && part.trim() !== '')
    if (parts.length === 0) {
      continue
    }
    if (role !== speaker) {
      sections.push(`## ${role === 'user' ? copy.user : copy.assistant}`)
      speaker = role
    }
    sections.push(...parts)
  }
  return `${sections.join('\n\n')}\n`
}

function blockMarkdown(
  block: NativeChatBlock,
  results: ReadonlyMap<NativeChatToolCallBlock, NativeChatToolResultBlock>,
  copy: NativeChatMarkdownCopy
): string | null {
  if (isWordlessProviderFrameBlock(block)) {
    return null
  }
  switch (block.type) {
    case 'text':
      return closeOpenMarkdownCodeFence(block.text.trim())
    case 'tool-call':
      return toolCallMarkdown(block, results.get(block), copy)
    case 'image-ref': {
      const ref = block.url ?? block.path
      return ref && !isInlineDataUrl(ref)
        ? `![${oneLine(block.alt ?? '').replace(/[[\]\\]/g, '\\$&')}](<${ref.replace(/[<>]/g, encodeURIComponent)}>)`
        : `_[${copy.imageOmitted}]_`
    }
    case 'subagent':
      return subagentMarkdown(block)
    case 'subagent-group':
      return block.agents.map(subagentMarkdown).join('\n\n')
    case 'tool-result':
    case 'background-task':
      // Results print under their call; background tasks carry no reply text.
      return null
  }
}

function toolCallMarkdown(
  call: NativeChatToolCallBlock,
  result: NativeChatToolResultBlock | undefined,
  copy: NativeChatMarkdownCopy
): string {
  const status = result
    ? result.isError
      ? copy.toolFailed
      : copy.toolDone
    : call.state === 'failed'
      ? copy.toolFailed
      : copy.toolNoResult
  const input = ellipsizeCodeUnits(oneLine(describeToolInput(call.input)), MAX_TOOL_INPUT_CHARS)
  const summary = [
    `<code>${escapeHtml(call.name)}</code>`,
    ...(input ? [escapeHtml(input)] : []),
    `(${status})`
  ].join(' ')
  const output = result ? trimmedToolOutput(result.output, copy) : ''
  if (!output) {
    return `<details><summary>${summary}</summary></details>`
  }
  const fence = markdownCodeFenceFor(output)
  return [
    '<details>',
    `<summary>${summary}</summary>`,
    '',
    fence,
    output,
    fence,
    '',
    '</details>'
  ].join('\n')
}

function trimmedToolOutput(output: string, copy: NativeChatMarkdownCopy): string {
  const lines = output.trimEnd().split('\n')
  const kept = lines.slice(0, MAX_TOOL_OUTPUT_LINES).join('\n')
  const omitted = lines.length - MAX_TOOL_OUTPUT_LINES
  const text = ellipsizeCodeUnits(kept, MAX_TOOL_OUTPUT_CHARS)
  return omitted > 0 ? `${text}\n${copy.linesOmitted(omitted)}` : text
}

function subagentMarkdown(entry: NativeChatSubagentEntry): string {
  const heading = `> **${escapeHtml(subagentFallbackText(entry))}**`
  const reply = entry.lastMessage?.trim()
  return reply ? `${heading}\n>\n${reply.replace(/^/gm, '> ')}` : heading
}

/** Results pair by call id where the provider names one, else with the next unanswered call. */
function pairToolResults(
  messages: readonly NativeChatMessage[]
): Map<NativeChatToolCallBlock, NativeChatToolResultBlock> {
  const pairs = new Map<NativeChatToolCallBlock, NativeChatToolResultBlock>()
  const byId = new Map<string, NativeChatToolCallBlock>()
  const unanswered: NativeChatToolCallBlock[] = []
  for (const message of messages) {
    for (const block of message.blocks) {
      if (block.type === 'tool-call') {
        if (block.callId) {
          byId.set(block.callId, block)
        } else {
          unanswered.push(block)
        }
      } else if (block.type === 'tool-result') {
        const call = block.callId ? byId.get(block.callId) : unanswered.shift()
        if (call && !pairs.has(call)) {
          pairs.set(call, block)
        }
      }
    }
  }
  return pairs
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
