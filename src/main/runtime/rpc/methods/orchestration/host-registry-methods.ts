import {
  HostListParams,
  HostRepoLinkListParams,
  HostRepoLinkParams,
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
      const { withHostFits } = await import('../../../orchestration/hosts/host-fit-inputs')
      const { hostRoom } =
        await import('../../../../../shared/orchestration/hosts/host-resource-fit')
      const hosts = await listRegisteredHosts(runtime, {
        refresh: params.refresh ? 'always' : 'never'
      })
      const fitted = withHostFits(runtime.getOrchestrationDb(), hosts, {})
      return {
        hosts: fitted.map(({ probeError: _probeError, logins: _logins, fit, ...host }) => ({
          ...host,
          ...(fit ? { room: hostRoom(fit) } : {})
        }))
      }
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.hostSet',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: HostSetParams,
    handler: async (params, ctx) => {
      const { updateHostSettings } =
        await import('../../../orchestration/hosts/host-settings-update')
      return updateHostSettings(ctx.runtime, params, ctx)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.hostRepoLink',
    access: { kind: 'localOnly', targets: {} },
    permission: 'workspace',
    params: HostRepoLinkParams,
    handler: async (params, ctx) => {
      const { setHostRepoLink } = await import('../../../orchestration/hosts/host-repo-links')
      return setHostRepoLink(ctx.runtime, params, ctx)
    }
  }),
  defineOrchestrationMethod({
    name: 'orchestration.hostRepoLinks',
    access: { kind: 'reads', targets: {}, collection: true },
    permission: 'workspace',
    params: HostRepoLinkListParams,
    handler: async (params, { runtime }) => {
      const { listRepoLinks } = await import('../../../orchestration/hosts/host-repo-links')
      return listRepoLinks(runtime, params)
    }
  })
]
