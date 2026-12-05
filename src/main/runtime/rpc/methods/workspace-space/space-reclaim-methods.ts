import { defineMethod } from '../../core'
import {
  SpaceReclaimApplyParams,
  SpaceReclaimScanParams
} from '../../../../../shared/rpc-contract/workspaces/space-reclaim-params'
import { scanSpaceReclaim } from '../../../../workspaces/space-reclaim/space-reclaim-scan'
import { applySpaceReclaimCandidate } from '../../../../workspaces/space-reclaim/space-reclaim-apply'

/** Space's reclaim list for the host that answers: desktops and paired servers alike. */
export const SPACE_RECLAIM_METHODS = [
  defineMethod({
    name: 'workspaceSpace.reclaimScan',
    permission: 'workspace',
    params: SpaceReclaimScanParams,
    handler: async (params, { runtime, signal }) =>
      scanSpaceReclaim(runtime.requireStore(), { idleDays: params.idleDays, signal })
  }),
  defineMethod({
    name: 'workspaceSpace.reclaimApply',
    permission: 'workspace',
    params: SpaceReclaimApplyParams,
    handler: async (params) => applySpaceReclaimCandidate(params.candidateId)
  })
]
