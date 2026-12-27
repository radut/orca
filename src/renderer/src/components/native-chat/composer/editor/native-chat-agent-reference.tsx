import {
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type Editor,
  type NodeViewProps
} from '@tiptap/react'
import { SquareTerminal, Users } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { NativeChatPromptPill } from './NativeChatPromptPill'
import { useNativeChatHostSessionLiveness } from '../pickers/use-native-chat-host-session-liveness'
import {
  agentReferenceToken,
  isAgentReferenceKind,
  printableAgentLabel,
  type OrchestrationAgentReference
} from '../../../../../../shared/orchestration/mailbox/orchestration-agent-reference'
import { closeHistory } from '@tiptap/pm/history'

function AgentReferencePill({ node, selected }: NodeViewProps): React.JSX.Element {
  const t = useTranslate()
  const label = String(node.attrs.label)
  const kind = isAgentReferenceKind(node.attrs.kind) ? node.attrs.kind : undefined
  const terminal = kind === 'terminal'
  const liveness = useNativeChatHostSessionLiveness(kind, String(node.attrs.address))
  // A chip brought back from a sent message knows its agent only once the chat is looked up.
  const agentType =
    String(node.attrs.agentType ?? '') || (liveness.state === 'live' ? liveness.agentType : '')
  const gone = liveness.state === 'gone'
  const renamed =
    liveness.state === 'live' &&
    liveness.name &&
    printableAgentLabel(liveness.name) !== label.replace(/ \([1-9][0-9]*\)$/, '')
      ? liveness.name
      : null
  const name = { name: label }
  const spoken = terminal
    ? t('components.native-chat.composer.terminalPillLabel', 'Terminal: {{name}}', name)
    : kind === 'chat'
      ? t('components.native-chat.composer.chatPillLabel', 'Chat: {{name}}', name)
      : t('components.native-chat.composer.agentPillLabel', 'Agent: {{name}}', name)
  const status = gone
    ? terminal
      ? t(
          'components.native-chat.composer.mentionTerminalGone',
          'This terminal is closed. The message still sends; the agent may not be able to read it.'
        )
      : t(
          'components.native-chat.composer.mentionChatGone',
          'This chat was deleted. The message still sends; the agent may not be able to read it.'
        )
    : renamed
      ? t('components.native-chat.composer.mentionRenamed', 'Now named "{{name}}"', {
          name: renamed
        })
      : undefined
  return (
    <NodeViewWrapper
      as="span"
      className="inline"
      contentEditable={false}
      data-native-chat-agent-reference={node.attrs.address}
    >
      <NativeChatPromptPill
        icon={terminal ? SquareTerminal : Users}
        // The agent's logo where it is known; a terminal keeps the terminal icon.
        avatar={
          agentType && !terminal ? (
            <AgentTypeIcon agentType={agentType} size={12} className="size-3" />
          ) : undefined
        }
        label={label}
        spokenLabel={status ? `${spoken}. ${status}` : spoken}
        title={status}
        muted={gone}
        trailing={
          renamed ? (
            <span aria-hidden className="shrink-0 opacity-70">
              {t('components.native-chat.composer.mentionRenamedTag', 'renamed')}
            </span>
          ) : undefined
        }
        selected={selected}
      />
    </NodeViewWrapper>
  )
}

export const NativeChatAgentReference = Node.create({
  name: 'nativeChatAgentReference',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({
    label: { default: '' },
    address: { default: '' },
    hostKey: { default: '' },
    kind: { default: '' },
    session: { default: '' },
    agentType: { default: '' }
  }),
  addNodeView: () => ReactNodeViewRenderer(AgentReferencePill),
  renderText: ({ node }) =>
    agentReferenceToken({
      label: String(node.attrs.label),
      address: String(node.attrs.address),
      hostKey: String(node.attrs.hostKey)
    }),
  renderHTML: ({ node }) => [
    'span',
    { 'data-native-chat-agent-reference': node.attrs.address },
    `@${node.attrs.label}`
  ]
})

/** A draft holds each agent once: references already in it, or repeated in the list, are skipped. */
export function insertAgentReferences(
  editor: Editor,
  candidates: OrchestrationAgentReference[]
): void {
  if (!editor.isEditable) {
    return
  }
  const present = new Set<string>()
  editor.state.doc.descendants((node) => {
    if (node.type.name === NativeChatAgentReference.name) {
      present.add(`${node.attrs.hostKey}\0${node.attrs.address}\0${node.attrs.kind ?? ''}`)
    }
  })
  const references = candidates.filter(({ hostKey, address, kind }) => {
    const key = `${hostKey}\0${address}\0${kind ?? ''}`
    return !present.has(key) && Boolean(present.add(key))
  })
  if (references.length === 0) {
    return
  }
  const { $to } = editor.state.selection
  const nextNode = $to.nodeAfter
  const endsNonFinalLine =
    !nextNode && $to.depth > 0 && $to.after(1) < editor.state.doc.content.size
  const hasRightSeparator = nextNode?.isText ? /^\s/u.test(nextNode.text ?? '') : endsNonFinalLine
  editor.view.dispatch(closeHistory(editor.state.tr))
  editor.commands.insertContent(
    references.flatMap((attrs, index) => [
      {
        type: NativeChatAgentReference.name,
        attrs: {
          ...attrs,
          kind: attrs.kind ?? '',
          session: attrs.session ?? '',
          agentType: attrs.agentType ?? ''
        }
      },
      ...(index < references.length - 1 || !hasRightSeparator ? [{ type: 'text', text: ' ' }] : [])
    ])
  )
  editor.view.dispatch(closeHistory(editor.state.tr))
}
