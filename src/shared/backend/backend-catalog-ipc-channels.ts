/** Repo, project, and folder catalog invoke channels routed through the desktop backend. */
export const BACKEND_CATALOG_IPC_INVOKE_CHANNELS = (
  [
    ['repos:list', 'repos:listWslMoved', 'repos:listHostCatalogSnapshots'],
    ['repos:add', 'repos:create', 'repos:update', 'repos:removeForHost'],
    ['repos:reorder', 'repos:reorderForHost', 'repos:isGitAvailable'],
    ['repos:clone', 'repos:checkCloneTarget', 'repos:cloneAbort'],
    ['repos:getDefaultCreateProjectParent', 'repos:getBaseRefDefault'],
    ['repos:searchBaseRefs', 'repos:searchBaseRefDetails'],
    ['projects:list', 'projects:create', 'projects:deleteStandalone', 'projects:update'],
    ['projects:getMultiRepoStatus', 'projects:getCompanionFileDiff', 'projects:probeMemberPath'],
    ['projects:listSecretBindings', 'projects:checkSecretsReadiness'],
    ['projects:setSecretBinding', 'projects:deleteSecretBinding'],
    ['projects:commitCompanionMember', 'projects:pushCompanionMember'],
    ['projectHostSetups:list', 'projectHostSetups:create', 'projectHostSetups:setupExistingFolder'],
    ['projectHostSetups:update', 'projectHostSetups:delete'],
    ['projectHostSetups:findExistingCheckouts'],
    ['projectGroups:list', 'projectGroups:create', 'projectGroups:delete'],
    ['projectGroups:update', 'projectGroups:updateMany', 'projectGroups:moveProject'],
    ['projectGroups:scanNested', 'projectGroups:cancelNestedScan', 'projectGroups:importNested'],
    ['projectGroups:checkHooks', 'projectGroups:upgradeToMultiRepoProject'],
    ['folderWorkspaces:list', 'folderWorkspaces:get', 'folderWorkspaces:getPathStatus'],
    ['folderWorkspaces:create', 'folderWorkspaces:update', 'folderWorkspaces:delete'],
    ['sparsePresets:list', 'sparsePresets:save', 'sparsePresets:remove']
  ] as const
).flat()
