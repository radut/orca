import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** Optional client-supplied scan identifier so cancellation targets a single scan without racing a retry. */
export const WorkspaceSpaceScanParams = lazyZodSchema(() =>
  z
    .object({ scanId: z.string().min(1).max(256).optional() })
    .strict()
    .default({})
)

/** Pull-based page request for cached or completed large workspace-space analyses. */
export const WorkspaceSpaceAnalysisPageParams = lazyZodSchema(() =>
  z
    .object({
      analysisId: z.string().min(1).max(128).optional(),
      repoOffset: z.number().int().min(0).optional(),
      worktreeOffset: z.number().int().min(0).optional()
    })
    .strict()
    .default({})
)

/** One workspace on the called host whose reinstallable folders are listed or freed. */
export const ReinstallableFoldersListParams = lazyZodSchema(() =>
  z.object({ worktreeId: z.string().min(1).max(4096) }).strict()
)

/** Paths from a listing the person confirmed; the host rescans and frees only those still selected. */
export const ReinstallableFoldersFreeParams = lazyZodSchema(() =>
  z
    .object({
      worktreeId: z.string().min(1).max(4096),
      relativePaths: z.array(z.string().min(1).max(4096)).min(1).max(500)
    })
    .strict()
)
