import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  runCodeBlockScript,
  type CodeBlockScriptRunner
} from '../../../../../src/shared/code-block-terminal-run'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'

/** Runs a code block in a background terminal of this workspace and reports its output; null elsewhere. */
export const MobileCodeBlockRunContext = createContext<CodeBlockScriptRunner | null>(null)

/** The session's runner. Code blocks never read it: only a settled agent reply hands it on to its own. */
export const MobileSessionCodeBlockRunnerContext = createContext<CodeBlockScriptRunner | null>(null)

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

type RunSupport = { client: RpcClient; worktreeId: string; supported: boolean }

/** The session's runner, once the host says its new terminals in `worktreeId` open a POSIX shell.
 *  A host without the check (older) or with PowerShell/cmd gets no Play. */
export function useMobileCodeBlockRunner(
  client: RpcClient | null,
  worktreeId: string | null
): CodeBlockScriptRunner | null {
  const [support, setSupport] = useState<RunSupport | null>(null)
  useEffect(() => {
    if (!client || !worktreeId) {
      return
    }
    let current = true
    const settle = (supported: boolean) => {
      if (current) {
        setSupport({ client, worktreeId, supported })
      }
    }
    client
      .sendRequest('terminal.codeBlockRunSupport', { worktree: `id:${worktreeId}` })
      .then((response) => settle(response.ok && supportedResult(response.result)))
      .catch(() => settle(false))
    return () => {
      current = false
    }
  }, [client, worktreeId])
  const supported =
    support !== null &&
    support.supported &&
    support.client === client &&
    support.worktreeId === worktreeId
  return useMemo(
    () => (client && worktreeId && supported ? mobileCodeBlockRunner(client, worktreeId) : null),
    [client, worktreeId, supported]
  )
}

/** Hands the session's Play to the code blocks under it only when they are a settled agent reply. */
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
