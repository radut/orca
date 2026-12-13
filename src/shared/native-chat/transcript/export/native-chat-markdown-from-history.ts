import type {
  AgentSessionHistoryRequest,
  AgentSessionHistoryResult
} from '../../../agent-session/agent-session-wire'
import { readAgentSessionFullHistory } from '../../../agent-session/view/agent-session-full-history-read'
import { projectStructuredAgentSessionMessages } from '../../../agent-session/view/structured-agent-session-message-projection'
import { nativeChatMarkdown, type NativeChatMarkdownSource } from './native-chat-markdown-export'

/** The whole saved chat as Markdown: the host decodes its transcript, this client renders it. */
export async function nativeChatMarkdownFromHistory(
  args: Omit<NativeChatMarkdownSource, 'messages'> & {
    sessionId: string
    readPage: (request: AgentSessionHistoryRequest) => Promise<AgentSessionHistoryResult>
  }
): Promise<string> {
  const { sessionId, readPage, ...source } = args
  const pages = await readAgentSessionFullHistory(sessionId, readPage)
  const messages = projectStructuredAgentSessionMessages(
    pages.flatMap((page) => page.items),
    [],
    pages.flatMap((page) => page.submissions)
  )
  return nativeChatMarkdown({ ...source, messages })
}
