import * as z from 'zod'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'

const cloneTargetSchema = z.looseObject({
  target: z.discriminatedUnion('status', [
    z.looseObject({ status: z.literal('free'), folderName: z.string() }),
    z.looseObject({
      status: z.literal('taken'),
      folderName: z.string(),
      reason: z.enum(['other-repository', 'not-empty']),
      suggestedFolderName: z.string().nullable()
    })
  ])
})

export type MobileCloneTarget = z.output<typeof cloneTargetSchema>['target']

// The phone needs only the new project's id: it reselects from repo.list, which the host owns.
const clonedRepoSchema = z.looseObject({
  repo: z.looseObject({ id: z.string(), displayName: z.string() })
})

// The host's own default parent for new projects (desktop's Create and Clone suggest it too).
export const cloneDefaultParentRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'repo.clone-default-parent',
    method: 'repo.defaultCreateParent',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('clone-default-parent', z.looseObject({ parentPath: z.string() }))
  })
)

export const cloneTargetCheckRead = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'repo.clone-target-check',
    method: 'repo.checkCloneTarget',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('clone-target', cloneTargetSchema)
  })
)

export const cloneProjectRun = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'repo.clone-project',
    method: 'repo.clone',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('cloned-repo', clonedRepoSchema)
  })
)
