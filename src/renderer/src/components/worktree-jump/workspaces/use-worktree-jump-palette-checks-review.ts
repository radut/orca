import { useMemo } from 'react'
import { buildWorktreeChecksReviewIndex } from '@/components/cmd-j/worktree-checks-review-index'

export function useWorktreeJumpPaletteChecksReview({
  worktrees,
  repoByHostIdentity,
  prCache,
  hostedReviewCache,
  settings
}: Parameters<typeof buildWorktreeChecksReviewIndex>[0]) {
  return useMemo(
    () =>
      buildWorktreeChecksReviewIndex({
        worktrees,
        repoByHostIdentity,
        prCache,
        hostedReviewCache,
        settings
      }),
    [worktrees, hostedReviewCache, prCache, repoByHostIdentity, settings]
  )
}
