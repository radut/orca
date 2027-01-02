import { defineMethod, type RpcContext } from '../../../../core'
import {
  RelayClientCertPutParams,
  RelayClientCsrParams
} from '../../../../../../../shared/rpc-contract/orchestration/relay-client-params'
import { isAgentRpcCaller } from '../../../../callers/rpc-caller-identity'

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

/** Only the person at this host's own app: never a paired Orca, a phone, or the orca CLI (which
 *  agents run too). On a headless host the owner deletes relay-client/relay.json instead. */
function hostOwner(ctx: Pick<RpcContext, 'caller' | 'clientKind'>): void {
  if (ctx.clientKind !== undefined || ctx.caller?.kind !== 'desktop') {
    throw new Error(
      'Only this host’s own app resets its relay identity; on a headless host, delete relay-client/relay.json in its user data.'
    )
  }
}

export const RELAY_CLIENT_METHODS = [
  defineMethod({
    name: 'relayClient.csr',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RelayClientCsrParams,
    handler: async (_params, ctx) => {
      coordinatorDevice(ctx)
      const { relayClientCsr } =
        await import('../../../../../orchestration/hosts/relay/relay-client-store')
      return relayClientCsr()
    }
  }),
  defineMethod({
    name: 'relayClient.certPut',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RelayClientCertPutParams,
    handler: async (params, ctx) => {
      const issuer = coordinatorDevice(ctx)
      const { putRelayClientCert } =
        await import('../../../../../orchestration/hosts/relay/relay-client-store')
      const stored = await putRelayClientCert(params, issuer)
      // From now on this Orca's own git on the host goes through the relay as well.
      const { applyRelayGitToHostProcess } =
        await import('../../../../../orchestration/hosts/relay/relay-host-tool-config')
      await applyRelayGitToHostProcess()
      return stored
    }
  }),
  // Rewrite rules and the npm config path for a job's terminal here; nothing secret.
  defineMethod({
    name: 'relayClient.toolConfig',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RelayClientCsrParams,
    handler: async (_params, ctx) => {
      coordinatorDevice(ctx)
      const { relayHostToolConfig } =
        await import('../../../../../orchestration/hosts/relay/relay-host-tool-config')
      return relayHostToolConfig()
    }
  }),
  defineMethod({
    name: 'relayClient.reset',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: RelayClientCsrParams,
    handler: async (_params, ctx) => {
      hostOwner(ctx)
      const { resetRelayClient } =
        await import('../../../../../orchestration/hosts/relay/relay-client-store')
      await resetRelayClient()
      return { reset: true }
    }
  })
]
