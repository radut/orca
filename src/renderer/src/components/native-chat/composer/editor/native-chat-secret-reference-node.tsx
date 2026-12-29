import {
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type JSONContent,
  type NodeViewProps
} from '@tiptap/react'
import { KeyRound } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { nativeChatSecretReferenceToken } from '#shared/native-chat/input/commands/native-chat-secret-reference'
import { NativeChatPromptPill } from './NativeChatPromptPill'

const SECRET_REFERENCE_NODE = 'nativeChatSecretReference'

export function secretReferenceContent(name: string): JSONContent {
  return {
    type: SECRET_REFERENCE_NODE,
    attrs: { name, token: nativeChatSecretReferenceToken(name) }
  }
}

function NativeChatSecretReferencePill({ node, selected }: NodeViewProps): React.JSX.Element {
  const t = useTranslate()
  const name = String(node.attrs.name)
  return (
    <NodeViewWrapper as="span" className="inline" contentEditable={false}>
      <NativeChatPromptPill
        icon={KeyRound}
        label={name}
        spokenLabel={t('components.native-chat.secretPicker.pillLabel', 'Secret: {{name}}', {
          name
        })}
        title={t(
          'components.native-chat.secretPicker.pillTitle',
          'Sent as {{token}}; the agent reads the value from its environment',
          { token: String(node.attrs.token) }
        )}
        selected={selected}
        data-native-chat-secret-reference={name}
      />
    </NodeViewWrapper>
  )
}

/** A project secret by name only. `token` (`${NAME}`) is the text drafts, history and the agent get. */
export const NativeChatSecretReference = Node.create({
  name: SECRET_REFERENCE_NODE,
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addNodeView: () => ReactNodeViewRenderer(NativeChatSecretReferencePill),
  addAttributes: () => ({ name: { default: '' }, token: { default: '' } }),
  renderText: ({ node }) => node.attrs.token,
  renderHTML: ({ node }) => ['span', { 'data-native-chat-secret-reference': node.attrs.name }]
})
