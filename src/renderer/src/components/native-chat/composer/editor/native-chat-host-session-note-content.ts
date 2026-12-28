import type { JSONContent } from '@tiptap/react'
import type { HostSessionNoteReference } from '../../../../../../shared/orchestration/mailbox/orchestration-host-session-notes'

const AGENT_REFERENCE_NODE = 'nativeChatAgentReference'

function referenceNode(reference: HostSessionNoteReference): JSONContent {
  return {
    type: AGENT_REFERENCE_NODE,
    attrs: {
      label: reference.label,
      address: reference.address,
      // The composer's host owns its chats and terminals; a note names no agent's host.
      hostKey: '',
      kind: reference.kind ?? '',
      session: reference.session ?? '',
      agentType: ''
    }
  }
}

function splitText(node: JSONContent, references: readonly HostSessionNoteReference[]) {
  const text = node.text ?? ''
  const parts: JSONContent[] = []
  let from = 0
  let index = 0
  while (index < text.length) {
    const reference =
      text[index] === '@'
        ? references.find(
            ({ spelled }) =>
              text.startsWith(spelled, index + 1) &&
              !/[\p{L}\p{N}_]/u.test(text[index + 1 + spelled.length] ?? '')
          )
        : undefined
    if (!reference) {
      index++
      continue
    }
    if (index > from) {
      parts.push({ ...node, text: text.slice(from, index) })
    }
    parts.push(referenceNode(reference))
    index += reference.spelled.length + 1
    from = index
  }
  if (parts.length === 0) {
    return [node]
  }
  return from < text.length ? [...parts, { ...node, text: text.slice(from) }] : parts
}

/** A sent message's `@<label>`s, for what its notes name, as chips again. */
export function withHostSessionReferenceNodes(
  document: JSONContent,
  references: readonly HostSessionNoteReference[]
): JSONContent {
  // Longest first, so `@Build 2` is never read as `@Build` and a stray "2".
  const ordered = [...references].sort((a, b) => b.spelled.length - a.spelled.length)
  return {
    ...document,
    content: document.content?.map((block) => ({
      ...block,
      content: block.content?.flatMap((node) =>
        node.type === 'text' && node.text?.includes('@') ? splitText(node, ordered) : [node]
      )
    }))
  }
}
