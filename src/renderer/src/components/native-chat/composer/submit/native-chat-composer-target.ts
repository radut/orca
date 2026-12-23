import { isRemoteRuntimePtyId } from '../../../../../../shared/remote-runtime/remote-runtime-pty-id'

export type NativeChatResolvedTarget = {
  ptyId: string
}

/** After Stop, use a queue card or a direct send held by the host until settlement. */
export type NativeChatAfterStopSend = 'queue' | 'send'

export function nativeChatComposerTargetIsRemote(ptyId: string | null): boolean {
  return ptyId !== null && isRemoteRuntimePtyId(ptyId)
}

/** Changes whenever the composer points at another pane, PTY, chat session, worktree or host. */
export function nativeChatComposerTargetKey(
  paneKey: string,
  targetPtyId: string | null,
  structured?: { sessionId?: string; worktreeId?: string; runtimeEnvironmentId?: string | null }
): string {
  return JSON.stringify([
    paneKey,
    targetPtyId,
    structured?.sessionId,
    structured?.worktreeId,
    structured?.runtimeEnvironmentId
  ])
}
