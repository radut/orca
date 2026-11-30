import { defineMethod, type RpcContext } from '../../core'
import {
  RelayClientCertPutParams,
  RelayClientCsrParams
} from '../../../../../shared/rpc-contract/orchestration/relay-client-params'
import { isAgentRpcCaller } from '../../callers/rpc-caller-identity'

/** Only a paired Orca (the coordinator that places work here) sets this host's relay identity;
 *  never a phone, a window, or the host's own CLI. Returns that coordinator's device ID. */
function coordinatorDevice(
  ctx: Pick<RpcContext, 'caller' | 'clientKind' | 'pairedDeviceId'>
): string {
  if (
    ctx.clientKind !== 'runtime' ||
    ctx.caller?.kind !== 'paired-device' ||
    isAgentRpcCaller(ctx.caller) ||
    !ctx.pairedDeviceId
  ) {
    throw new Error('Only the coordinator paired with this host sets its relay identity.')
  }
  return ctx.pairedDeviceId
}

/** Only someone at this host (its app or its own CLI), never a paired Orca or a phone. */
function hostOwner(ctx: Pick<RpcContext, 'caller' | 'clientKind'>): void {
  if (
    ctx.clientKind !== undefined ||
    (ctx.caller?.kind !== 'desktop' && ctx.caller?.kind !== 'local-cli')
  ) {
    throw new Error('Only this host’s own app or CLI resets its relay identity.')
  }
}

export const RELAY_CLIENT_METHODS = [
  defineMethod({
    name: 'relayClient.csr',
    permission: 'workspace',
    params: RelayClientCsrParams,
    handler: async (_params, ctx) => {
      coordinatorDevice(ctx)
      const { relayClientCsr } =
        await import('../../../orchestration/hosts/relay/relay-client-store')
      return relayClientCsr()
    }
  }),
  defineMethod({
    name: 'relayClient.certPut',
    permission: 'workspace',
    params: RelayClientCertPutParams,
    handler: async (params, ctx) => {
      const issuer = coordinatorDevice(ctx)
      const { putRelayClientCert } =
        await import('../../../orchestration/hosts/relay/relay-client-store')
      return putRelayClientCert(params, issuer)
    }
  }),
  defineMethod({
    name: 'relayClient.reset',
    permission: 'workspace',
    params: RelayClientCsrParams,
    handler: async (_params, ctx) => {
      hostOwner(ctx)
      const { resetRelayClient } =
        await import('../../../orchestration/hosts/relay/relay-client-store')
      await resetRelayClient()
      return { reset: true }
    }
  })
]
