import { useMemo } from 'react'
import type { NativeChatImageRuntimeContext } from '../media/images/native-chat-image-runtime-context'
import type { NativeChatHostSetup } from './native-chat-host-setup'
import { useNativeChatCodeBlockRunPlace } from './native-chat-code-block-run-place'

/** A chat's host and workspace without its own setup (a terminal-backed chat, a bot room member's
 *  turn), so its code blocks can offer Play there; sign-in and install are not this chat's to offer. */
export function useNativeChatTerminalChatSetup(
  runtimeContext: NativeChatImageRuntimeContext
): NativeChatHostSetup | null {
  const target = runtimeContext?.target
  const { worktreeId, updateHost } = useNativeChatCodeBlockRunPlace(
    target,
    runtimeContext?.worktreeId,
    runtimeContext?.worktreePath
  )
  return useMemo(
    () =>
      target && (worktreeId || updateHost)
        ? {
            signIn: null,
            install: null,
            host: target,
            codeBlockWorktreeId: worktreeId,
            codeBlockRunUpdateHost: updateHost
          }
        : null,
    [target, worktreeId, updateHost]
  )
}
