// One host's agent login links, shared by every view of them so a change shows everywhere at once.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { AgentLoginSlotsState } from '../../../../../../shared/agent-logins/agent-login-slot-types'
import type { RpcMethodName } from '../../../../../../shared/rpc-contract/rpc-params-catalog.generated'

type Entry = { state: AgentLoginSlotsState | null; error: string | null }

const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()

function keyOf(target: RuntimeClientTarget): string {
  return target.kind === 'environment' ? `env:${target.environmentId}` : 'local'
}

function publish(target: RuntimeClientTarget, entry: Entry): void {
  entries.set(keyOf(target), entry)
  for (const listener of listeners) {
    listener()
  }
}

// A host that answers without slots (an older or differently built one) has no login switching.
function hasSlots(reply: unknown): reply is AgentLoginSlotsState {
  return (
    typeof reply === 'object' && reply !== null && 'slots' in reply && Array.isArray(reply.slots)
  )
}

function slotsState(reply: unknown): AgentLoginSlotsState | null {
  return hasSlots(reply) ? reply : null
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export async function refreshAgentLoginSlots(target: RuntimeClientTarget): Promise<void> {
  try {
    const reply = await callRuntimeRpc<unknown>(target, 'accounts.loginSlots', undefined, {
      background: true
    })
    publish(target, { state: slotsState(reply), error: null })
  } catch (cause) {
    // An older host has no login switching: show nothing rather than an error.
    publish(target, { state: entries.get(keyOf(target))?.state ?? null, error: errorText(cause) })
  }
}

/** Runs one change on the host and shows the state it answers with; throws the host's refusal. */
/** An `accounts.*` login-slot method, named without its prefix. */
export type AgentLoginSlotsMethod = RpcMethodName extends infer M
  ? M extends `accounts.${infer S extends `loginSlots${string}`}`
    ? S
    : never
  : never

export async function changeAgentLoginSlots(
  target: RuntimeClientTarget,
  method: AgentLoginSlotsMethod,
  params: Record<string, unknown>
): Promise<void> {
  const reply = await callRuntimeRpc<unknown>(target, `accounts.${method}`, params)
  publish(target, { state: slotsState(reply), error: null })
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** `poll` keeps meters moving while a settings view shows them; a chat row reads once. */
export function useAgentLoginSlots(
  target: RuntimeClientTarget,
  options: { enabled?: boolean; poll?: boolean } = {}
): Entry {
  const enabled = options.enabled !== false
  const poll = options.poll !== false
  const key = keyOf(target)
  const read = useCallback(() => entries.get(key) ?? EMPTY, [key])
  const entry = useSyncExternalStore(subscribe, read, read)
  const environmentId = target.kind === 'environment' ? target.environmentId : null
  useEffect(() => {
    if (!enabled) {
      return
    }
    const requestTarget: RuntimeClientTarget = environmentId
      ? { kind: 'environment', environmentId }
      : { kind: 'local' }
    void refreshAgentLoginSlots(requestTarget)
    if (!poll) {
      return
    }
    // Usage moves on its own; keep the meters and the selected login current while shown.
    return installWindowVisibilityInterval({
      run: () => void refreshAgentLoginSlots(requestTarget),
      intervalMs: 30_000,
      slowWhileUnfocused: true
    })
  }, [environmentId, enabled, poll])
  return entry
}

const EMPTY: Entry = { state: null, error: null }
