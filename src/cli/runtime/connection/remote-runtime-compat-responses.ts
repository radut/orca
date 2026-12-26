import {
  describeRuntimeCompatBlock,
  evaluateRuntimeCompat
} from '../../../shared/remote-runtime/protocol/protocol-compat'
import {
  MIN_COMPATIBLE_RUNTIME_SERVER_VERSION,
  RUNTIME_PROTOCOL_VERSION
} from '../../../shared/remote-runtime/protocol/protocol-version'
import type { RuntimeRpcResponse } from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { RuntimeStatus } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { RuntimeClientError } from './types'

/** Its machine can't reach the WSL host now: stopped, or stopped idle by its Orca. */
export function isHostUnreachable(response: RuntimeRpcResponse<unknown>): boolean {
  return response.ok === false && response.error.code === 'remote_runtime_unavailable'
}

/** `orca status` reads without waking, so it says the host may only be idle. */
export function relayedProbeRefusal<TResult>(
  response: RuntimeRpcResponse<TResult>,
  machineName: string
): RuntimeRpcResponse<TResult> {
  if (response.ok) {
    return response
  }
  const message = `${machineName} can’t reach this WSL host right now: it is idle or stopped. A command that names it wakes an idle host; start a stopped one in Orca on ${machineName}.`
  return { ...response, error: { ...response.error, message } }
}

export function assertRuntimeCompatible(status: RuntimeStatus): void {
  const verdict = evaluateRuntimeCompat({
    clientProtocolVersion: RUNTIME_PROTOCOL_VERSION,
    minCompatibleServerProtocolVersion: MIN_COMPATIBLE_RUNTIME_SERVER_VERSION,
    serverProtocolVersion: status.runtimeProtocolVersion ?? status.protocolVersion,
    serverMinCompatibleClientProtocolVersion:
      status.minCompatibleRuntimeClientVersion ?? status.minCompatibleMobileVersion
  })
  if (verdict.kind === 'blocked') {
    throw new RuntimeClientError('incompatible_runtime', describeRuntimeCompatBlock(verdict))
  }
}
