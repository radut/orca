import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { formatAgentTypeLabel } from '../../../../../../shared/agent-status/presentation/agent-type-label'
import { isTuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent-config'
import { resolveUnifiedTabLabel } from '../../../../../../shared/workspace-layout/tab-groups/tab-title-resolution'
import type { AgentSessionHistoryResult } from '../../../../../../shared/agent-session/agent-session-wire'
import type { NativeChatMarkdownCopy } from '../../../../../../shared/native-chat/transcript/export/native-chat-markdown-export'
import { nativeChatMarkdownFromHistory } from '../../../../../../shared/native-chat/transcript/export/native-chat-markdown-from-history'

export type NativeChatMarkdownExportMode = 'save' | 'copy'

/** Paired web clients have no local save dialog; they can still copy. */
export function canSaveNativeChatMarkdown(): boolean {
  return !isPairedWebClientWindow()
}

/** The chat's tab in this workspace; null when it is gone. */
export type NativeChatMarkdownSubject = { worktreeId: string; sessionId: string }

function markdownCopy(): NativeChatMarkdownCopy {
  return {
    user: translate('components.native-chat.markdownExport.user', 'User'),
    assistant: translate('components.native-chat.markdownExport.assistant', 'Assistant'),
    agent: translate('components.native-chat.markdownExport.agent', 'Agent'),
    model: translate('components.native-chat.markdownExport.model', 'Model'),
    date: translate('components.native-chat.markdownExport.date', 'Date'),
    toolDone: translate('components.native-chat.markdownExport.toolDone', 'done'),
    toolFailed: translate('components.native-chat.markdownExport.toolFailed', 'failed'),
    toolNoResult: translate('components.native-chat.markdownExport.toolNoResult', 'no result'),
    imageOmitted: translate('components.native-chat.markdownExport.imageOmitted', 'image omitted'),
    linesOmitted: (count) =>
      translate('components.native-chat.markdownExport.linesOmitted', '… {{count}} more lines', {
        count,
        defaultValue_one: '… {{count}} more line'
      })
  }
}

/** A file name from the chat title, or the name typed after `/export`, ending in `.md`. */
export function nativeChatMarkdownFileName(title: string, requested?: string): string {
  const base = (requested?.trim() || title.trim() || 'chat').split(/[\\/]/).at(-1) || 'chat'
  return /\.(md|markdown)$/i.test(base) ? base : `${base}.md`
}

async function readNativeChatMarkdown(
  subject: NativeChatMarkdownSubject
): Promise<{ markdown: string; title: string }> {
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[subject.worktreeId]?.find(
    (entry) => entry.contentType === 'agent-session' && entry.entityId === subject.sessionId
  )
  const target = tab ? structuredAgentSessionTargetForTab(state, tab) : null
  if (!tab || !target) {
    throw new Error('Chat host is unavailable')
  }
  const agent = tab.agentSessionAgent
  const title = resolveUnifiedTabLabel(tab, state.settings?.tabAutoGenerateTitle === true)
  const markdown = await nativeChatMarkdownFromHistory({
    sessionId: subject.sessionId,
    readPage: (request) =>
      callStructuredAgentSession<AgentSessionHistoryResult>(
        target,
        'agentSession.history',
        request
      ),
    title: title || translate('components.native-chat.markdownExport.untitled', 'Chat'),
    agentLabel: agent
      ? isTuiAgent(agent)
        ? getAgentLabel(agent)
        : formatAgentTypeLabel(agent)
      : '',
    copy: markdownCopy()
  })
  return { markdown, title }
}

/** Saves through the desktop's save dialog or copies; a remote chat's file is written on this computer. */
export async function exportNativeChatMarkdown(
  subject: NativeChatMarkdownSubject,
  mode: NativeChatMarkdownExportMode,
  requestedName?: string
): Promise<void> {
  try {
    const { markdown, title } = await readNativeChatMarkdown(subject)
    if (mode === 'copy') {
      await window.api.ui.writeClipboardText(markdown)
      toast.success(
        translate('components.native-chat.markdownExport.copied', 'Chat copied as Markdown')
      )
      return
    }
    const saved = await window.api.fs.saveDownloadedFile({
      suggestedName: nativeChatMarkdownFileName(title, requestedName),
      content: markdown,
      encoding: 'utf8'
    })
    if (!saved.canceled) {
      toast.success(translate('components.native-chat.markdownExport.saved', 'Chat exported'), {
        description: saved.destinationPath
      })
    }
  } catch {
    toast.error(
      translate('components.native-chat.markdownExport.failed', 'Unable to export this chat')
    )
  }
}
