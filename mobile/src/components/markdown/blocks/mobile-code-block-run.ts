import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  runCodeBlockScript,
  type CodeBlockScriptRunner
} from '../../../../../src/shared/code-block-terminal-run'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { isMobileMethodUnavailableError } from '../../../transport/rpc/mobile-method-unavailable'

/** Runs a code block in a background terminal of this workspace and reports its output; `outdated`
 *  when the host's Orca predates Play, so the block says to update it; null elsewhere. */
export type MobileCodeBlockRun = CodeBlockScriptRunner | 'outdated' | null

export const MobileCodeBlockRunContext = createContext<MobileCodeBlockRun>(null)

/** The session's runner. Code blocks never read it: only a settled agent reply hands it on to its own. */
export const MobileSessionCodeBlockRunnerContext = createContext<MobileCodeBlockRun>(null)

/** Code blocks run in `worktreeId` on the host `client` talks to. */
export function mobileCodeBlockRunner(
  client: RpcClient,
  worktreeId: string
): CodeBlockScriptRunner {
  return (block, onUpdate) =>
    runCodeBlockScript({
      worktreeId,
      block,
      onUpdate,
      call: async <T>(method: string, params: unknown) => {
        const response = await client.sendRequest(method, params)
        if (!response.ok) {
          throw new Error(response.error.message)
        }
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the runner names each method's result shape.
        return response.result as T
      }
    })
}

function supportedResult(result: unknown): boolean {
  return typeof result === 'object' && result !== null && 'supported' in result
    ? result.supported === true
    : false
}

type RunSupport = {
  client: RpcClient
  worktreeId: string
  supported: boolean | 'outdated'
}

/** The session's runner, once the host says its new terminals in `worktreeId` open a POSIX shell.
 *  A host without the check (older) gets `outdated`; one with PowerShell/cmd gets no Play. */
export function useMobileCodeBlockRunner(
  client: RpcClient | null,
  worktreeId: string | null
): MobileCodeBlockRun {
  const [support, setSupport] = useState<RunSupport | null>(null)
  useEffect(() => {
    if (!client || !worktreeId) {
      return
    }
    let current = true
    const settle = (supported: RunSupport['supported']) => {
      if (current) {
        setSupport({ client, worktreeId, supported })
      }
    }
    client
      .sendRequest('terminal.codeBlockRunSupport', { worktree: `id:${worktreeId}` })
      .then((response) =>
        settle(
          response.ok
            ? supportedResult(response.result)
            : isMobileMethodUnavailableError(response.error.code, response.error.message)
              ? 'outdated'
              : false
        )
      )
      .catch(() => settle(false))
    return () => {
      current = false
    }
  }, [client, worktreeId])
  const supported =
    support !== null && support.client === client && support.worktreeId === worktreeId
      ? support.supported
      : false
  return useMemo(
    () =>
      supported === 'outdated'
        ? 'outdated'
        : client && worktreeId && supported
          ? mobileCodeBlockRunner(client, worktreeId)
          : null,
    [client, worktreeId, supported]
  )
}

/** Hands the session's Play to the code blocks under it only when they are a settled agent reply:
 *  a growing reply's last block may still be partial, even when its fence looks closed. */
export function MobileSettledReplyCodeBlockRunScope(props: {
  settled: boolean
  children: ReactNode
}) {
  const run = useContext(MobileSessionCodeBlockRunnerContext)
  return createElement(
    MobileCodeBlockRunContext.Provider,
    { value: props.settled ? run : null },
    props.children
  )
}

/** A bot room member's turn: its blocks run in that member's own folder, not the session's. */
export function MobileFolderCodeBlockRunScope(props: {
  client: RpcClient
  worktreeId: string | null
  children: ReactNode
}) {
  const run = useMobileCodeBlockRunner(props.client, props.worktreeId)
  return createElement(MobileSessionCodeBlockRunnerContext.Provider, { value: run }, props.children)
}
