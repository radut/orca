import { ModalBoundary } from '@/app-shell/root-surfaces/app-root-surface-boundaries'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { useAppStoreKey } from '@/store/use-app-store-keys'

const BringChangesInDialog = lazy(() => import('./BringChangesInDialog'))

/** Mounted at the root so the dialog outlives the menu that opened it. */
export function BringChangesInDialogHost(): React.JSX.Element | null {
  const open = useAppStoreKey('activeModal', (activeModal) => activeModal === 'bring-changes-in')
  return open ? (
    <ModalBoundary boundaryId="modal.bring-changes-in" resetKey>
      <BringChangesInDialog />
    </ModalBoundary>
  ) : null
}
