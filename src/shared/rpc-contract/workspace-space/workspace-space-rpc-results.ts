import type { WorkspaceSpaceAnalyzeResult } from '../../workspace-disk-space/workspace-space-types'
import type {
  ReinstallableFoldersFreeResult,
  ReinstallableFoldersListResult
} from '../../workspace-disk-space/reinstallable-folders'

export type WorkspaceSpaceRpcResults = {
  'workspaceSpace.analyze': WorkspaceSpaceAnalyzeResult
  'workspaceSpace.listReinstallableFolders': ReinstallableFoldersListResult
  'workspaceSpace.freeReinstallableFolders': ReinstallableFoldersFreeResult
}
