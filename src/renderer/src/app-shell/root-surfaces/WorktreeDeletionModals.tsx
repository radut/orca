import { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStore } from '../../store/index'
import { ModalBoundary } from './app-root-surface-boundaries'

const DeleteWorktreeDialog = lazy(
  () => import('../../components/sidebar/workspace-actions/deletion/DeleteWorktreeDialog')
)
const PreservedBranchBatchReviewModal = lazy(
  () =>
    import('../../components/sidebar/workspace-actions/deletion/PreservedBranchBatchReviewModal')
)

export function WorktreeDeletionModals(): React.JSX.Element {
  const activeModal = useAppStore((s) => s.activeModal)
  return (
    <Suspense fallback={null}>
      {activeModal === 'delete-worktree' ? (
        <ModalBoundary boundaryId="modal.delete-worktree" resetKey>
          <DeleteWorktreeDialog />
        </ModalBoundary>
      ) : null}
      {activeModal === 'preserved-branch-review' ? (
        <ModalBoundary boundaryId="modal.preserved-branch-review" resetKey>
          <PreservedBranchBatchReviewModal />
        </ModalBoundary>
      ) : null}
    </Suspense>
  )
}
