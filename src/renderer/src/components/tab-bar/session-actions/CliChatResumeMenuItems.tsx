import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { useState } from 'react'
import { useAppStore } from '@/store/index'
import { ContextMenuItem, ContextMenuSeparator } from '@/components/ui/context-menu'
import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import { CliChatResumeMenuItem } from './CliChatResumeMenuItem'
import { resolveCliChatResumeSource } from './cli-chat-resume-source'
import { makePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import {
  isNativeChatTabWideFallbackSafe,
  resolveNativeChatActiveLayoutLeafId
} from '@/lib/agent-session/tab-identity/native-chat-leaf-routing'
import { runCliChatResume, useCliChatResumePending } from './cli-chat-resume-run'

export function CliChatResumeMenuItems({
  tab,
  leadingSeparator,
  chatShortcut,
  onComplete
}: {
  tab: Pick<TerminalTab, 'id' | 'worktreeId'>
  leadingSeparator: boolean
  chatShortcut?: string | null
  onComplete?: () => void
}): React.JSX.Element | null {
  const [source] = useState(() =>
    resolveCliChatResumeSource(useAppStore.getState(), readRuntimeStatuses(), { tab })
  )
  const [shortcutPaneMatches] = useState(() => {
    const layout = useAppStore.getState().terminalLayoutsByTabId[tab.id]
    const activeLeafId = resolveNativeChatActiveLayoutLeafId(layout)
    // Mirror the toggle shortcut's pane choice so the label never names another pane's resume.
    return activeLeafId
      ? source?.paneKey === makePaneKey(tab.id, activeLeafId)
      : isNativeChatTabWideFallbackSafe(layout)
  })
  const pending = useCliChatResumePending(source)
  // Radix disables pointer events on disabled items, so a tooltip-less "update" item would only confuse.
  if (!source || source.hostUpdateRequired) {
    return null
  }
  return (
    <>
      {leadingSeparator ? <ContextMenuSeparator /> : null}
      <CliChatResumeMenuItem
        Item={ContextMenuItem}
        pending={pending}
        shortcut={shortcutPaneMatches ? chatShortcut : null}
        onSelect={(event) => {
          event.preventDefault()
          void runCliChatResume(source).finally(() => onComplete?.())
        }}
      />
    </>
  )
}
