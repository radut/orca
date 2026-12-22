import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore
} from 'react'
import type { ReactNode } from 'react'
import {
  runCodeBlockScript,
  type CodeBlockRunState,
  type CodeBlockScriptRunner
} from '../../../../../src/shared/code-block-terminal-run'
import type { CodeBlockScript } from '../../../../../src/shared/code-block-terminal-script'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import { isMobileMethodUnavailableError } from '../../../transport/rpc/mobile-method-unavailable'

/** Where a running block's terminal opens: the session's own terminal tab, keyboard and accessory bar. */
export type MobileCodeBlockRunTerminalView = {
  /** Shows the run's terminal tab; false while the session doesn't list it yet. */
  open: (handle: string) => boolean
  /** The run ended: back to the tab `open` left, if the run's terminal is still in front. */
  returnFrom: (handle: string) => void
}

/** Play for this session's code blocks; `scope` keeps another workspace's runs apart. A bot room
 *  member's folder has no session tab to open, so its runs have no `terminal`. */
export type MobileCodeBlockRunner = {
  scope: string
  run: CodeBlockScriptRunner
  terminal: MobileCodeBlockRunTerminalView | null
}

/** Runs a code block in a background terminal of this workspace and reports its output; `outdated`
 *  when the host's Orca predates Play, so the block says to update it; null elsewhere. */
export type MobileCodeBlockRun = MobileCodeBlockRunner | 'outdated' | null

export const MobileCodeBlockRunContext = createContext<MobileCodeBlockRun>(null)

/** The session's runner. Code blocks never read it: only a settled agent reply hands it on to its own. */
export const MobileSessionCodeBlockRunnerContext = createContext<MobileCodeBlockRun>(null)

// Outside React: Interact swaps the chat for the run's terminal, which unmounts the block.
const runs = new Map<string, CodeBlockRunState>()
const listeners = new Set<() => void>()
// Finished runs past this many, oldest first, give their output back; running ones always stay.
const KEPT_RUNS_MAX = 100

function setRun(key: string, state: CodeBlockRunState): void {
  runs.delete(key)
  runs.set(key, state)
  for (const [oldKey, old] of runs) {
    if (runs.size <= KEPT_RUNS_MAX) {
      break
    }
    if (old.status !== 'running') {
      runs.delete(oldKey)
    }
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The latest run of the block at `key`, if Play ran it. */
export function useMobileCodeBlockRun(key: string): CodeBlockRunState | undefined {
  return useSyncExternalStore(
    subscribe,
    useCallback(() => runs.get(key), [key])
  )
}

/** Runs `block` unless the block at `key` still runs; once it ends, leaves its terminal for the chat. */
export function startMobileCodeBlockRun(
  key: string,
  runner: MobileCodeBlockRunner,
  block: CodeBlockScript
): void {
  if (runs.get(key)?.status === 'running') {
    return
  }
  let handle: string | null = null
  void runner.run(block, (state) => {
    if (state.status === 'running') {
      handle = state.terminal?.handle ?? handle
    } else if (handle) {
      runner.terminal?.returnFrom(handle)
    }
    setRun(key, state)
  })
}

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
  worktreeId: string | null,
  terminal: MobileCodeBlockRunTerminalView | null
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
          ? { scope: worktreeId, run: mobileCodeBlockRunner(client, worktreeId), terminal }
          : null,
    [client, worktreeId, supported, terminal]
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
  const run = useMobileCodeBlockRunner(props.client, props.worktreeId, null)
  return createElement(MobileSessionCodeBlockRunnerContext.Provider, { value: run }, props.children)
}
