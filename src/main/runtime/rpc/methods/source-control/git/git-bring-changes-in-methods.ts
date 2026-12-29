import { defineMethod, type RpcContext } from '../../../core'
import { WorktreeSelector } from '#shared/rpc-contract/source-control/git-core-params'
import {
  GitBringChangesInApply,
  GitBringChangesInUndo
} from '#shared/rpc-contract/source-control/git-bring-changes-in-params'

// Why the caller: Undo answers only the client that brought the changes in.
function callerId(context: RpcContext): string {
  // A teammate reaches the shared agent's workspaces, never the owner's main checkout this writes.
  if (context.callerScope?.kind === 'bot-share') {
    throw new Error('Bringing changes in is only available to the owner of this host.')
  }
  return context.pairedDeviceId ?? context.clientId ?? 'host-owner'
}

/** "Bring changes into the main checkout": a person starts these from the workspace menu or Source Control. */
export const GIT_BRING_CHANGES_IN_METHODS = [
  defineMethod({
    name: 'git.bringChangesInPreview',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    params: WorktreeSelector,
    handler: async (params, context) => {
      callerId(context)
      return context.runtime.parts.commands.gitCommands.bringChangesInRuntimeGit({
        action: 'preview',
        worktree: params.worktree
      })
    }
  }),
  defineMethod({
    name: 'git.bringChangesInApply',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    params: GitBringChangesInApply,
    handler: async (params, context) =>
      context.runtime.parts.commands.gitCommands.bringChangesInRuntimeGit({
        action: 'apply',
        callerId: callerId(context),
        ...params
      })
  }),
  defineMethod({
    name: 'git.bringChangesInUndo',
    permission: 'workspace',
    share: 'not-shared',
    callers: { phone: 'refused', teammate: { class: 'scoped', hostWindow: 'none', member: false } },
    params: GitBringChangesInUndo,
    handler: async (params, context) =>
      context.runtime.parts.commands.gitCommands.bringChangesInRuntimeGit({
        action: 'undo',
        callerId: callerId(context),
        ...params
      })
  })
]
