import { Share } from 'react-native'
import { Share as ShareIcon } from 'lucide-react-native'
import type { ActionSheetAction } from '../../../components/sheets/ActionSheetModal'
import type { Translate } from '../../../i18n/mobile-i18n'
import type { MobileSessionGroups } from '../../mobile-session-groups'
import { callAgentSession } from '../agent-session/mobile-structured-agent-session-rpc'
import type { AgentSessionHistoryResult } from '../../../../../src/shared/agent-session/agent-session-wire'
import { formatAgentTypeLabel } from '../../../../../src/shared/agent-status/presentation/agent-type-label'
import type { NativeChatMarkdownCopy } from '../../../../../src/shared/native-chat/transcript/export/native-chat-markdown-export'
import { nativeChatMarkdownFromHistory } from '../../../../../src/shared/native-chat/transcript/export/native-chat-markdown-from-history'

function markdownCopy(t: Translate): NativeChatMarkdownCopy {
  return {
    user: t('session.nativeChatMarkdown.user', 'User'),
    assistant: t('session.nativeChatMarkdown.assistant', 'Assistant'),
    agent: t('session.nativeChatMarkdown.agent', 'Agent'),
    model: t('session.nativeChatMarkdown.model', 'Model'),
    date: t('session.nativeChatMarkdown.date', 'Date'),
    toolDone: t('session.nativeChatMarkdown.toolDone', 'done'),
    toolFailed: t('session.nativeChatMarkdown.toolFailed', 'failed'),
    toolNoResult: t('session.nativeChatMarkdown.toolNoResult', 'no result'),
    imageOmitted: t('session.nativeChatMarkdown.imageOmitted', 'image omitted'),
    linesOmitted: (count) =>
      t('session.nativeChatMarkdown.linesOmitted', '… {{count}} more lines', {
        count,
        defaultValue_one: '… {{count}} more line'
      })
  }
}

/** The chat's whole history from the computer, handed to the share sheet as Markdown text. */
export function getMobileNativeChatMarkdownShareActions(args: {
  controller: Pick<MobileSessionGroups, 'connection' | 'feedback'>
  tab: { sessionId: string; agent: string; title: string }
  t: Translate
}): ActionSheetAction[] {
  const { client } = args.controller.connection
  const { showToast } = args.controller.feedback
  const { tab, t } = args
  if (!client) {
    return []
  }
  const share = async (): Promise<void> => {
    const title = tab.title || t('session.nativeChatMarkdown.untitled', 'Chat')
    try {
      const markdown = await nativeChatMarkdownFromHistory({
        sessionId: tab.sessionId,
        readPage: (request) =>
          callAgentSession<AgentSessionHistoryResult>(client, 'agentSession.history', request),
        title,
        agentLabel: formatAgentTypeLabel(tab.agent),
        copy: markdownCopy(t)
      })
      await Share.share({ title, message: markdown })
    } catch {
      showToast(t('session.nativeChatMarkdown.failed', 'Couldn’t share this chat.'), 3000)
    }
  }
  return [
    {
      id: 'shareMarkdown',
      label: t('session.nativeChatMarkdown.share', 'Share as Markdown'),
      icon: ShareIcon,
      closeBeforePress: true,
      onPress: () => void share()
    }
  ]
}
