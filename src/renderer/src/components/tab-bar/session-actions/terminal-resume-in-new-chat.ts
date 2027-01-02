import { useAppStore } from '@/store/index'
import { readRuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { resolveCliChatResumeSource } from './cli-chat-resume-source'
import { runCliChatResume } from './cli-chat-resume-run'

/** The pane menu's resume-in-new-chat action; false when the pane has nothing its host can move. */
export function resumeTerminalInNewChat(args: {
  tabId: string
  worktreeId: string
  paneKey?: string
}): boolean {
  const source = resolveCliChatResumeSource(useAppStore.getState(), readRuntimeStatuses(), {
    tab: { id: args.tabId, worktreeId: args.worktreeId },
    paneKey: args.paneKey
  })
  if (!source || source.hostUpdateRequired) {
    return false
  }
  void runCliChatResume(source, true)
  return true
}
