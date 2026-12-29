import { defineMethod } from '../../core'
import {
  WorkspacePortKillHostParams,
  WorkspacePortKillParams,
  WorkspacePortProbePageParams,
  WorkspacePortScanHostParams,
  WorkspacePortScanParams,
  WorkspacePortShareParams
} from '#shared/rpc-contract/workspaces/workspace-ports-params'
import { probeWorkspacePortPage } from '../../../../ports/workspace-port-page-probe'
import type { RpcResultByMethod } from '#shared/rpc-contract/rpc-result-by-method'
import { listPortShares, revokePortShare, sharePort } from '../../../../ports/port-shares'

export const WORKSPACE_PORT_METHODS = [
  defineMethod({
    name: 'workspacePorts.scan',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: WorkspacePortScanParams,
    handler: async (params, { runtime }): Promise<RpcResultByMethod['workspacePorts.scan']> =>
      runtime.parts.commands.workspacePorts.scan(params.repoId, params.background)
  }),
  defineMethod({
    name: 'workspacePorts.kill',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: WorkspacePortKillParams,
    handler: async (params, { runtime }): Promise<RpcResultByMethod['workspacePorts.kill']> =>
      runtime.parts.commands.workspacePorts.kill({
        repoId: params.repoId,
        pid: params.pid,
        port: params.port
      })
  }),
  defineMethod({
    name: 'workspacePorts.probePage',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused', viewWindow: 'own-fact' },
    params: WorkspacePortProbePageParams,
    handler: async (params): Promise<RpcResultByMethod['workspacePorts.probePage']> =>
      probeWorkspacePortPage(params)
  }),
  defineMethod({
    name: 'workspacePorts.scanHost',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: WorkspacePortScanHostParams,
    handler: async (params, { runtime }): Promise<RpcResultByMethod['workspacePorts.scanHost']> =>
      runtime.parts.commands.workspacePorts.scanOnHost(params.worktree)
  }),
  defineMethod({
    name: 'workspacePorts.killHost',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none' } },
    params: WorkspacePortKillHostParams,
    handler: async (params, { runtime }): Promise<RpcResultByMethod['workspacePorts.killHost']> =>
      runtime.parts.commands.workspacePorts.killOnHost({
        worktree: params.worktree,
        executionHostId: params.executionHostId,
        pid: params.pid,
        port: params.port
      })
  }),
  // Owner-only (teammates are refused every method outside their table): a link is never made for them.
  defineMethod({
    name: 'workspacePorts.share',
    permission: 'host-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: WorkspacePortShareParams,
    handler: async (params) => sharePort(params.port)
  }),
  defineMethod({
    name: 'workspacePorts.listShares',
    permission: 'host-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: null,
    handler: async () => listPortShares()
  }),
  defineMethod({
    name: 'workspacePorts.revokeShare',
    permission: 'host-admin',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: 'refused' },
    params: WorkspacePortShareParams,
    handler: async (params) => ({ revoked: revokePortShare(params.port) })
  })
]
