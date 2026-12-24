import { useCallback, useEffect, useRef, useState } from 'react'
import * as z from 'zod'
import { bindDeferredRpcOperation, defineRpcOperation } from '../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../transport/rpc/rpc-operation-result-reader'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import type { SendRequestOptions } from '../transport/rpc/unvalidated-rpc-request-port'
import type { ExecutionHostId } from '../../../src/shared/execution-host/execution-host'
import { scopeRpcClientToExecutionHost } from '../worktree/execution-hosts/execution-host-scoped-rpc-client'
import type { AgentActivityChange, AgentListRow } from './agent-list-rows'

// The host's bound on one request's pane keys.
const PANE_KEYS_PER_REQUEST = 500
const applied = rpcResultVariant('applied', z.object({ applied: z.literal(true) }))

const agentActivitySetReadWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'agentActivity.mobile-set-read',
    method: 'agentActivity.setRead',
    acceptance: 'require-result-or-throw',
    barrier: 'after-caller-barrier',
    read: applied
  })
)
const agentActivityClearWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'agentActivity.mobile-clear',
    method: 'agentActivity.clear',
    acceptance: 'require-result-or-throw',
    barrier: 'after-caller-barrier',
    read: applied
  })
)

const agentActivityMarkWrite = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'agentActivity.mobile-set-aside',
    method: 'agentActivity.mark',
    acceptance: 'require-result-or-throw',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('marked', z.object({ revision: z.number() }))
  })
)

const agentActivityMarksRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'agentActivity.mobile-hidden-read',
    method: 'agentActivity.marks',
    acceptance: 'require-result-or-throw',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant(
      'marks',
      z.object({
        marks: z
          .object({ hiddenAtByPaneKey: z.record(z.string(), z.unknown()).optional() })
          .optional()
      })
    )
  })
)

/** Clears a desktop's hidden agents, so its lists show them again. */
async function showHiddenAgents(client: RpcClient): Promise<void> {
  const { marks } = agentActivityMarksRead.interpret(
    await agentActivityMarksRead.request(client, {}, { failWhenDisconnected: true })
  )
  const keys = Object.keys(marks?.hiddenAtByPaneKey ?? {})
  for (let start = 0; start < keys.length; start += PANE_KEYS_PER_REQUEST) {
    const shown = Object.fromEntries(
      keys.slice(start, start + PANE_KEYS_PER_REQUEST).map((key) => [key, null])
    )
    agentActivityMarkWrite.interpret(
      await agentActivityMarkWrite.request(
        client,
        { patch: { hiddenAtByPaneKey: shown } },
        { failWhenDisconnected: true }
      )
    )
  }
}

export type AgentActivityFailure = Readonly<{ hostId: string; needsDesktopWindow: boolean }>

export async function sendAgentActivity(
  client: RpcClient,
  paneKeys: string[],
  change: AgentActivityChange,
  options?: SendRequestOptions & { upToTimestamp?: number }
): Promise<void> {
  const { upToTimestamp, ...requestOptions } = options ?? {}
  for (let start = 0; start < paneKeys.length; start += PANE_KEYS_PER_REQUEST) {
    const chunk = paneKeys.slice(start, start + PANE_KEYS_PER_REQUEST)
    if ('setAside' in change) {
      // The host stamps these with its own clock; any positive value asks for now.
      const marks = Object.fromEntries(chunk.map((paneKey) => [paneKey, 1]))
      const field = change.setAside === 'hide' ? 'hiddenAtByPaneKey' : 'snoozedAtByPaneKey'
      agentActivityMarkWrite.interpret(
        await agentActivityMarkWrite.request(client, { patch: { [field]: marks } }, requestOptions)
      )
    } else if ('cleared' in change) {
      agentActivityClearWrite.interpret(
        await agentActivityClearWrite.request(
          client,
          { paneKeys: chunk, ...(upToTimestamp !== undefined ? { upToTimestamp } : {}) },
          requestOptions
        )
      )
    } else {
      agentActivitySetReadWrite.interpret(
        await agentActivitySetReadWrite.request(
          client,
          {
            paneKeys: chunk,
            read: !change.unread,
            ...(upToTimestamp !== undefined ? { upToTimestamp } : {})
          },
          requestOptions
        )
      )
    }
  }
}

// The RPC applies one cutoff to every pane in a batch. A later turn on another pane is not evidence of a view.
function* activityBatches(rows: readonly AgentListRow[]): Generator<[number, string[]]> {
  const batches = new Map<number, string[]>()
  for (const row of rows) {
    // Match withFallbackActivity even when a session boundary postdates the last event.
    const cutoff = Math.max(row.timeAt, row.entry.agent.stateStartedAt)
    const keys = batches.get(cutoff) ?? []
    keys.push(row.entry.agent.paneKey)
    batches.set(cutoff, keys)
  }
  for (const [cutoff, keys] of batches) {
    for (let start = 0; start < keys.length; start += PANE_KEYS_PER_REQUEST) {
      yield [cutoff, keys.slice(start, start + PANE_KEYS_PER_REQUEST)]
    }
  }
}

/**
 * Sends read and clear changes to each row's desktop, showing them until that desktop's next
 * list read carries them; a refused write rolls back to the desktop's list and reports which
 * desktop refused.
 */
export function useAgentActivityWrites(
  clients: readonly { hostId: string; client: RpcClient }[],
  refetchHost: (hostId: string, executionHost?: ExecutionHostId) => Promise<void>
) {
  const [pending, setPending] = useState<
    Readonly<Record<string, { change: AgentActivityChange; token: number; through: number }>>
  >({})
  const writes = useRef(new Map<string, Promise<void>>())
  const tokenRef = useRef(0)
  const clientsRef = useRef(clients)
  useEffect(() => {
    clientsRef.current = clients
  }, [clients])

  const apply = useCallback(
    async (
      rows: readonly AgentListRow[],
      change: AgentActivityChange
    ): Promise<AgentActivityFailure[]> => {
      tokenRef.current += 1
      const token = tokenRef.current
      // A relayed host keeps its own agents' marks, so its rows are one write to it.
      const rowsByPlace = new Map<string, [AgentListRow, ...AgentListRow[]]>()
      for (const row of rows) {
        const place = `${row.hostId}\n${row.entry.executionHost?.id ?? ''}`
        const group = rowsByPlace.get(place)
        if (group) {
          group.push(row)
        } else {
          rowsByPlace.set(place, [row])
        }
      }
      setPending((previous) => ({
        ...previous,
        ...Object.fromEntries(
          rows.map((row) => [
            row.key,
            { change, token, through: Math.max(row.timeAt, row.entry.agent.stateStartedAt) }
          ])
        )
      }))
      const settle = (written: readonly AgentListRow[]) => {
        const keys = new Set(written.map((row) => row.key))
        setPending((previous) =>
          Object.fromEntries(
            Object.entries(previous).filter(
              ([key, entry]) => entry.token !== token || !keys.has(key)
            )
          )
        )
      }
      const outcomes = await Promise.all(
        [...rowsByPlace].map(async ([place, placeRows]): Promise<AgentActivityFailure | null> => {
          // A later write must not cancel the refresh the earlier optimistic change is waiting for.
          const queue = writes.current
          const previous = queue.get(place)
          let finish!: () => void
          const done = new Promise<void>((resolve) => {
            finish = resolve
          })
          queue.set(place, done)
          const { hostId, entry: agentEntry } = placeRows[0]
          const executionHost = agentEntry.executionHost?.id
          try {
            const client = clientsRef.current.find((entry) => entry.hostId === hostId)?.client
            const generation = client?.getGeneration?.()
            if (previous) {
              await previous
            }
            if (
              !client ||
              client.getState() !== 'connected' ||
              client.getGeneration?.() !== generation ||
              (executionHost && client.carriesRpcEnvelope?.() === false) ||
              !clientsRef.current.some(
                (entry) => entry.hostId === hostId && entry.client === client
              )
            ) {
              throw new Error('desktop not connected')
            }
            const target = executionHost
              ? scopeRpcClientToExecutionHost(client, executionHost)
              : client
            let refused = false
            for (const [upToTimestamp, paneKeys] of activityBatches(placeRows)) {
              if (client.getGeneration?.() !== generation) {
                throw new Error('desktop reconnected')
              }
              try {
                await sendAgentActivity(target, paneKeys, change, {
                  failWhenDisconnected: true,
                  upToTimestamp
                })
              } catch (error) {
                if (
                  !(
                    error instanceof Error && error.message.includes('agent_activity_not_clearable')
                  )
                ) {
                  throw error
                }
                refused = true
              }
            }
            // The host's next list already carries the change; hold the guess until it lands.
            await refetchHost(hostId, executionHost)
            return refused ? { hostId, needsDesktopWindow: false } : null
          } catch (error) {
            // A timeout or a partial batch may still have applied; roll back to what the desktop has.
            await refetchHost(hostId, executionHost)
            return {
              hostId,
              needsDesktopWindow:
                error instanceof Error &&
                error.message.includes('agent_activity_needs_desktop_window')
            }
          } finally {
            if (queue.get(place) === done) {
              queue.delete(place)
            }
            finish()
            settle(placeRows)
          }
        })
      )
      return outcomes.filter((outcome): outcome is AgentActivityFailure => outcome !== null)
    },
    [refetchHost]
  )

  /** Every connected desktop shows its hidden agents again; returns the desktops that refused. */
  const showHidden = useCallback(async (): Promise<string[]> => {
    const connected = clientsRef.current.filter(({ client }) => client.getState() === 'connected')
    const failed = await Promise.all(
      connected.map(async ({ hostId, client }) => {
        try {
          await showHiddenAgents(client)
          return null
        } catch {
          return hostId
        } finally {
          await refetchHost(hostId)
        }
      })
    )
    return failed.filter((hostId) => hostId !== null)
  }, [refetchHost])

  return { pendingActivity: pending, apply, showHidden }
}
