import type {
  RuntimeRpcResponse,
  RuntimeRpcSuccess
} from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { PairedRuntimeConnection } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import type {
  CliStatusResult,
  RuntimeStatus
} from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { runtimeHostConnectionState } from '../../../shared/remote-runtime/host-status/runtime-host-connection-state'
import { projectRemoteAppStatus } from '../../../shared/remote-runtime/session-graph/cli-app-status-projection'
import { readMetadata } from '../profile/metadata'
import { isProcessRunning } from './runtime-pid-liveness'
import { runtimeNotRunningError } from './runtime-restarting-error'
import type { RuntimeSourceFence } from './runtime-source-fence'
import type { RemoteRuntimeCompatGate } from './remote-runtime-compat-gate'
import { openLocalRuntimeStream } from './local-stream-transport'
import { loadWebSocketTransport } from '../client-lazy-loaders'
import { RuntimeClientError, RuntimeRpcFailureError } from './types'
import { RemoteRuntimeClientError } from '../../../shared/remote-runtime/remote-runtime-client-error'
import type { RemoteRuntimeTransportSubscription } from '../../../shared/remote-runtime/requests/remote-runtime-subscription-contract'
import { subscribeThroughCompatGate } from './remote-runtime-compat-subscribe'

export type RuntimeStreamCallbacks<TResult> = {
  onResponse: (response: RuntimeRpcResponse<TResult>) => void
  onError: (error: Error) => void
  onClose: () => void
}

export type RuntimeStreamSubscription = {
  unsubscribe: () => void
  /** Request/reply on the stream's own socket; absent where only `RuntimeClient.call` reaches the host. */
  request?: (method: string, params: unknown, timeoutMs: number) => Promise<unknown>
}

export function buildRemoteCliStatusResult(
  environmentSelector: string | null,
  response: RuntimeRpcSuccess<RuntimeStatus>
): RuntimeRpcSuccess<CliStatusResult> {
  const s = response.result
  return {
    id: response.id,
    ok: true,
    result: {
      target: { kind: 'environment', environment: environmentSelector ?? 'pairing-code' },
      app: projectRemoteAppStatus(s),
      runtime: {
        state: s.graphStatus === 'ready' ? 'ready' : 'graph_not_ready',
        reachable: true,
        connectionState: runtimeHostConnectionState({ hasStatusEntry: true, status: s }),
        runtimeId: s.runtimeId,
        ...(s.appVersion ? { appVersion: s.appVersion } : {}),
        ...(s.remoteUpdateSupport ? { remoteUpdateSupport: s.remoteUpdateSupport } : {}),
        ...(s.capabilities ? { capabilities: s.capabilities } : {}),
        ...(s.degradations ? { degradations: s.degradations } : {})
      },
      graph: { state: s.graphStatus }
    },
    _meta: response._meta
  }
}

export async function subscribeRuntimeClient<TResult>(args: {
  isRemote: boolean
  userDataPath: string
  fence: RuntimeSourceFence
  getRemote: () => Promise<[RemoteRuntimeCompatGate, PairedRuntimeConnection | null]>
  method: string
  params: unknown
  timeoutMs: number
  signal?: AbortSignal
  callbacks: RuntimeStreamCallbacks<TResult>
}): Promise<RuntimeStreamSubscription> {
  if (args.isRemote) {
    const [transport, [remoteCompat, connection]] = await Promise.all([
      loadWebSocketTransport(),
      args.getRemote()
    ])
    const { close, sendRequest } = await subscribeThroughCompatGate<TResult>(remoteCompat, {
      transport,
      connection: connection!,
      method: args.method,
      params: args.params,
      timeoutMs: args.timeoutMs,
      signal: args.signal,
      callbacks: args.callbacks
    })
    const unsubscribe = (): void => close()
    return sendRequest ? { unsubscribe, request: streamRequest(sendRequest) } : { unsubscribe }
  }
  const metadata = readMetadata(args.userDataPath)
  try {
    const source = await args.fence.check(metadata, args.method)
    return await openLocalRuntimeStream<TResult>(
      metadata,
      args.method,
      args.params,
      args.timeoutMs,
      args.callbacks,
      source,
      args.signal
    )
  } catch (error) {
    if (
      error instanceof RuntimeClientError &&
      error.code === 'runtime_unavailable' &&
      !isProcessRunning(metadata.pid)
    ) {
      throw runtimeNotRunningError()
    }
    throw error
  }
}

// A paired host's subscription socket answers requests, sparing each one a new handshake.
function streamRequest(
  sendRequest: NonNullable<RemoteRuntimeTransportSubscription['sendRequest']>
): NonNullable<RuntimeStreamSubscription['request']> {
  return async (method, params, timeoutMs) => {
    let response
    try {
      response = await sendRequest(method, params, timeoutMs)
    } catch (error) {
      throw error instanceof RemoteRuntimeClientError
        ? new RuntimeClientError(error.code, error.message, error.data)
        : error
    }
    if (response.ok === false) {
      throw new RuntimeRpcFailureError(response)
    }
    return response.result
  }
}
