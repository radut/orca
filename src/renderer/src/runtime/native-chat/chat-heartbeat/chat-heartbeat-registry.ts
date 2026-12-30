import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useAppStore } from '@/store/index'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { getAgentPaneExecutionHost } from '@/store/slices/agent-status/pane-authority/agent-pane-execution-host'
import { tryRuntimeTargetForWorktreeOwner } from '@/store/slices/worktrees/listing/worktree-owner-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  ChatHeartbeat,
  ChatHeartbeatList,
  ChatHeartbeatSetInput,
  ChatHeartbeatSetResult
} from '../../../../../shared/native-chat/chat-heartbeat/chat-heartbeat-contract'

/** A chat's heartbeat address: the host that runs it and its Orca session ID. */
export type ChatHeartbeatChat = { target: RuntimeClientTarget; orcaSessionId: string }

// Beats are minutes apart, so a slow read still shows each one and a stop soon after; hidden windows skip it.
const REFRESH_MS = 30_000

type HostHeartbeats = {
  target: RuntimeClientTarget
  byId: ReadonlyMap<string, ChatHeartbeat>
  watchers: number
  stopRefresh: (() => void) | null
}

const hosts = new Map<string, HostHeartbeats>()
const listeners = new Set<() => void>()

function hostKey(target: RuntimeClientTarget): string {
  return target.kind === 'local' ? 'local' : `env:${target.environmentId}`
}

function publish(): void {
  for (const listener of listeners) {
    listener()
  }
}

function hostOf(target: RuntimeClientTarget): HostHeartbeats {
  const key = hostKey(target)
  let host = hosts.get(key)
  if (!host) {
    host = { target, byId: new Map(), watchers: 0, stopRefresh: null }
    hosts.set(key, host)
  }
  return host
}

async function refresh(target: RuntimeClientTarget): Promise<void> {
  try {
    const { heartbeats } = await callRuntimeRpc<ChatHeartbeatList>(
      target,
      'chatHeartbeat.list',
      {},
      { background: true }
    )
    const host = hostOf(target)
    const previous = host.byId
    // Keep unchanged entries' identity so only the chats whose heartbeat moved re-render.
    const byId = new Map<string, ChatHeartbeat>()
    for (const beat of heartbeats) {
      const kept = previous.get(beat.orcaSessionId)
      const entry = kept && sameHeartbeat(kept, beat) ? kept : beat
      byId.set(beat.orcaSessionId, entry)
      // A chat cleared since names its tab by the session running now, not the /clear root.
      if (beat.chatSessionId) {
        byId.set(beat.chatSessionId, entry)
      }
    }
    host.byId = byId
    publish()
  } catch {
    // An older or unreachable host has no heartbeats to show.
  }
}

function sameHeartbeat(a: ChatHeartbeat, b: ChatHeartbeat): boolean {
  return (
    a.everyMs === b.everyMs &&
    a.message === b.message &&
    a.maxBeats === b.maxBeats &&
    a.beats === b.beats &&
    a.lastBeatAt === b.lastBeatAt &&
    a.startedAt === b.startedAt &&
    a.chatSessionId === b.chatSessionId
  )
}

function watch(target: RuntimeClientTarget): () => void {
  const host = hostOf(target)
  host.watchers += 1
  if (!host.stopRefresh) {
    void refresh(target)
    host.stopRefresh = installWindowVisibilityInterval({
      run: () => void refresh(target),
      intervalMs: REFRESH_MS
    })
  }
  return () => {
    host.watchers -= 1
    if (host.watchers === 0 && host.stopRefresh) {
      host.stopRefresh()
      host.stopRefresh = null
    }
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Sets, changes or (with `off`) stops a chat's heartbeat on the host that runs it. */
export async function setChatHeartbeat(
  target: RuntimeClientTarget,
  input: ChatHeartbeatSetInput
): Promise<ChatHeartbeatSetResult> {
  const result = await callRuntimeRpc<ChatHeartbeatSetResult>(target, 'chatHeartbeat.set', input)
  await refresh(target)
  return result
}

/** The host an agent's pane runs on (its workspace's owner when unstamped), as a stable target. */
export function usePaneRuntimeTarget(
  paneKey: string | null,
  worktreeId: string
): RuntimeClientTarget | null {
  const key = useAppStore((s) => {
    const host = paneKey
      ? getAgentPaneExecutionHost(s, paneKey, s.agentStatusByPaneKey.get(paneKey))
      : null
    const target =
      (host ? structuredAgentSessionTargetForHost(host) : null) ??
      tryRuntimeTargetForWorktreeOwner(s, worktreeId)
    return target ? hostKey(target) : null
  })
  return useMemo(
    () =>
      key
        ? hostOf(
            key === 'local'
              ? { kind: 'local' }
              : { kind: 'environment', environmentId: key.slice(4) }
          ).target
        : null,
    [key]
  )
}

/** The chat's heartbeat as its host last reported it; null when it has none. */
export function useChatHeartbeat(
  target: RuntimeClientTarget | null,
  orcaSessionId: string | null | undefined
): ChatHeartbeat | null {
  useEffect(() => (target && orcaSessionId ? watch(target) : undefined), [target, orcaSessionId])
  return useSyncExternalStore(subscribe, () =>
    target && orcaSessionId ? (hosts.get(hostKey(target))?.byId.get(orcaSessionId) ?? null) : null
  )
}
