import { useEffect, useState } from 'react'
import { useAppStore } from '@/store/index'
import { getRuntimeEnvironmentDisplayName } from '@/store/repos/owner-routing'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { useNativeChatHostShell } from './native-chat-host-shell'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

type RunSupport = 'supported' | 'unsupported' | 'outdated'
type HostAnswer = { key: string; support: RunSupport }

// Every turn of a bot room asks for the same folder: one question per host and folder a minute.
const ASK_REUSE_MS = 60_000
const asked = new Map<string, { at: number; answer: Promise<RunSupport | null> }>()

function askHost(
  key: string,
  environmentId: string,
  worktreeId: string
): Promise<RunSupport | null> {
  const recent = asked.get(key)
  if (recent && Date.now() - recent.at < ASK_REUSE_MS) {
    return recent.answer
  }
  const answer = callRuntimeRpc<{ supported?: unknown }>(
    { kind: 'environment', environmentId },
    'terminal.codeBlockRunSupport',
    { worktree: `id:${worktreeId}` },
    { background: true }
  ).then(
    (result): RunSupport => (result?.supported === true ? 'supported' : 'unsupported'),
    // Offline or refused stays hidden; only an older build is worth telling.
    (error: unknown) =>
      error instanceof RuntimeRpcCallError && error.code === 'method_not_found' ? 'outdated' : null
  )
  asked.set(key, { at: Date.now(), answer })
  return answer
}

/** Where a chat's shell blocks run: its workspace when the host can run them there, or the name
 *  of a host whose Orca predates Play, so the block can say to update it instead of hiding Play. */
export type NativeChatCodeBlockRunPlace = {
  worktreeId: string | null
  updateHost: string | null
}

/** This computer answers from its own shell setting; a paired host is asked, since only it knows
 *  its build and the shell its new terminals open. */
export function useNativeChatCodeBlockRunPlace(
  target: RuntimeClientTarget | undefined,
  worktreeId: string | null | undefined,
  worktreePath?: string | null
): NativeChatCodeBlockRunPlace {
  const host = target ?? LOCAL_TARGET
  // Play types a POSIX-quoted `sh` line; PowerShell and cmd can't run it, while fish, bash and zsh can.
  const shell = useNativeChatHostShell(host, worktreeId, worktreePath)
  const environmentId = host.kind === 'environment' ? host.environmentId : null
  const hostName = useAppStore((s) =>
    environmentId ? getRuntimeEnvironmentDisplayName(s, environmentId) : null
  )
  const key = environmentId && worktreeId ? `${environmentId}\0${worktreeId}` : null
  const [answer, setAnswer] = useState<HostAnswer | null>(null)
  useEffect(() => {
    if (!key || !environmentId || !worktreeId) {
      return
    }
    let current = true
    void askHost(key, environmentId, worktreeId).then((support) => {
      if (current && support) {
        setAnswer({ key, support })
      }
    })
    return () => {
      current = false
    }
    // The host's verified shell changes when it reconnects, which is when to ask again.
  }, [key, environmentId, worktreeId, shell])
  if (!worktreeId) {
    return { worktreeId: null, updateHost: null }
  }
  if (!environmentId) {
    return { worktreeId: shell === 'posix' ? worktreeId : null, updateHost: null }
  }
  const support = answer?.key === key ? answer.support : null
  return {
    worktreeId: support === 'supported' ? worktreeId : null,
    updateHost: support === 'outdated' ? hostName : null
  }
}
