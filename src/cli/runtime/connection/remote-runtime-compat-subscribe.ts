import type { PairedRuntimeConnection } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import type { RuntimeRpcResponse } from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { RuntimeStatus } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { recordRuntimeEnvironmentUsage } from '../../../shared/remote-runtime/host-store/runtime-environment-usage-record'
import type { RemoteRuntimeCompatGate } from './remote-runtime-compat-gate'
import { assertMachineRelays } from './relayed-wsl-route'
import { RuntimeRpcFailureError } from './types'
import type {
  sendWebSocketRequest,
  sendWebSocketRequestWithStatusPreflight,
  subscribeWebSocket
} from './websocket-transport'

/** Opens a stream on a paired host through its compat gate; a relayed host is checked on the
 *  stream's own socket before the relay routes it. */
export async function subscribeThroughCompatGate<TResult>(
  gate: RemoteRuntimeCompatGate,
  args: {
    transport: {
      sendWebSocketRequest: typeof sendWebSocketRequest
      sendWebSocketRequestWithStatusPreflight: typeof sendWebSocketRequestWithStatusPreflight
      subscribeWebSocket: typeof subscribeWebSocket
    }
    connection: PairedRuntimeConnection
    method: string
    params: unknown
    timeoutMs: number
    signal?: AbortSignal
    callbacks: Parameters<typeof subscribeWebSocket<TResult>>[4]
  }
): Promise<Awaited<ReturnType<typeof subscribeWebSocket>>> {
  const { connection, relay } = await gate.prepareSubscribe(args)
  const handle = await args.transport.subscribeWebSocket<TResult>(
    connection,
    args.method,
    args.params,
    args.timeoutMs,
    args.callbacks,
    relay
      ? {
          signal: args.signal,
          envelope: { executionHost: relay.route.executionHost },
          beforeSubscribe: async (sendRequest) => {
            // Verify machine relay support on the same authenticated socket before routing.
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: status.get replies with RuntimeStatus.
            const status = (await sendRequest(
              'status.get',
              undefined,
              args.timeoutMs
            )) as RuntimeRpcResponse<RuntimeStatus>
            if (status.ok === false) {
              throw new RuntimeRpcFailureError(status)
            }
            assertMachineRelays(status, relay.name)
            gate.noteVerifiedStatus(status.result)
            recordRuntimeEnvironmentUsage(relay.userDataPath, relay.route.pairedEnvironmentId, {
              runtimeId: status._meta.runtimeId
            })
          }
        }
      : { signal: args.signal }
  )
  // A relayed socket reaches the relay machine, not the host, so it carries no requests.
  return relay ? { ...handle, sendRequest: undefined } : handle
}
