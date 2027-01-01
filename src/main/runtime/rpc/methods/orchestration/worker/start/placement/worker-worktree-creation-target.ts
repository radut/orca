import type { WorkspaceKey } from '../../../../../../../../shared/workspace/identity/workspace-scope'
import type { CrossStoreParentRef } from '../../../../../../../../shared/worktree/lineage-types'
import type { WorkspaceBotOwner } from '../../../../../../../../shared/worktree/types'

/** The repo a new worker worktree is created in, and its parent for `new-child`. */
export type WorkerWorktreeCreationTarget = {
  repoSelector: string
  parentWorktreeId?: string
  /** Set instead of `parentWorktreeId` when the caller is a folder workspace (a bot's home, say). */
  parentFolderWorkspace?: WorkspaceKey
  /** The paired coordinator's own workspace, on its machine. */
  crossStoreParent?: CrossStoreParentRef
  /** Durable bot owner passed by the paired coordinator for this worker's workspace. */
  botOwner?: WorkspaceBotOwner
}
