import type { WorkspaceSpaceAnalyzeResult } from '../../workspace-disk-space/workspace-space-types'
import type {
  ReinstallableFoldersFreeResult,
  ReinstallableFoldersListResult
} from '../../workspace-disk-space/reinstallable-folders'
import type { SpaceReclaimApplyResult } from '../../workspace-disk-space/space-reclaim-types'

export type WorkspaceSpaceRpcResults = {
  'workspaceSpace.analyze': WorkspaceSpaceAnalyzeResult
  'workspaceSpace.listReinstallableFolders': ReinstallableFoldersListResult
  'workspaceSpace.freeReinstallableFolders': ReinstallableFoldersFreeResult
  'workspaceSpace.reclaimApply': SpaceReclaimApplyResult
}
