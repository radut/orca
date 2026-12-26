import type {
  ReinstallableFoldersFreeResult,
  ReinstallableFoldersListResult
} from '../../workspace-disk-space/reinstallable-folders'

export type WorkspaceSpaceRpcResults = {
  'workspaceSpace.listReinstallableFolders': ReinstallableFoldersListResult
  'workspaceSpace.freeReinstallableFolders': ReinstallableFoldersFreeResult
}
