import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { WorktreeSelector } from './git-core-params'

export const GitBringChangesInApply = lazyZodSchema(() =>
  WorktreeSelector.extend({
    mode: z.enum(['staged', 'merge']),
    // The host refuses unless its fresh plan still has this HEAD and result.
    expectedMainHead: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/),
    expectedResultTree: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/)
  })
)

export const GitBringChangesInUndo = lazyZodSchema(() =>
  WorktreeSelector.extend({
    undoId: z.string().uuid()
  })
)
