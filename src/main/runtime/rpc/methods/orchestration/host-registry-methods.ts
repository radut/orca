import {
  HostListParams,
  HostSetParams
} from '../../../../../shared/rpc-contract/orchestration/orchestration-host-registry-params'
import type { HostListResult } from '../../../../../shared/orchestration/hosts/host-registry-contract'
import { defineOrchestrationMethod } from './access/orchestration-method-access'

export const ORCHESTRATION_HOST_REGISTRY_METHODS = [
  defineOrchestrationMethod({
    name: 'orchestration.hostList',
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    params: HostListParams,
    handler: async (params, { runtime }): Promise<HostListResult> => {
      const { listRegisteredHosts } = await import('../../../orchestration/hosts/host-registry')
      const hosts = await listRegisteredHosts(runtime, {
        refresh: params.refresh ? 'always' : 'never'
      })
      return { hosts: hosts.map(({ probeError: _probeError, logins: _logins, ...host }) => host) }
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.hostSet',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: HostSetParams,
    handler: async (params, { runtime, orchestrationCaller }) => {
      const { updateHostSettings } =
        await import('../../../orchestration/hosts/host-settings-update')
      return updateHostSettings(runtime, params, { orchestrationCaller })
    }
  })
]
