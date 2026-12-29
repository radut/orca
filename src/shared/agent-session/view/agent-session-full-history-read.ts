import {
  AGENT_SESSION_HISTORY_MAX_LIMIT,
  type AgentSessionHistoryPage,
  type AgentSessionHistoryRequest,
  type AgentSessionHistoryResult
} from '../agent-session-wire'

/** Every saved history page of a chat, oldest first, read through whichever host serves it. */
export async function readAgentSessionFullHistory(
  sessionId: string,
  readPage: (request: AgentSessionHistoryRequest) => Promise<AgentSessionHistoryResult>
): Promise<AgentSessionHistoryPage[]> {
  const pages: AgentSessionHistoryPage[] = []
  let request: AgentSessionHistoryRequest = {
    sessionId,
    direction: 'tail',
    limit: AGENT_SESSION_HISTORY_MAX_LIMIT
  }
  for (;;) {
    const history = await readPage(request)
    if (!history.ok) {
      throw new Error('Chat history is unavailable')
    }
    pages.push(history.page)
    const oldest = history.page.window.oldest
    if (!history.page.hasOlder || !oldest) {
      return pages.toReversed()
    }
    request = {
      sessionId,
      direction: 'before',
      cursor: oldest,
      limit: AGENT_SESSION_HISTORY_MAX_LIMIT
    }
  }
}
