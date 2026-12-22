import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { showBrowserOpenFailure } from '@/lib/browser/workspace/workspace-browser-open-failure-toast'
import * as tabReveal from '@/runtime/window-ownership/window-ownership-tab-reveal'
import { useAppStore } from '../../../store/index'
import type { WorktreeEventRuntime } from './worktree-event-runtime'

/** Activates (and reveals) the workspace another window or the CLI routed to this window. */
export function registerActivateWorktreeIpcBridge(
  unsubs: (() => void)[],
  worktreeRuntime: WorktreeEventRuntime
): void {
  unsubs.push(
    window.api.ui.onActivateWorktree((request) => {
      const folder = tabReveal.prepareFolderReveal(request)
      if (request.portUrl) {
        void import('@/lib/workspace-ports/workspace-port-actions')
          .then(({ openRoutedWorkspacePort }) => openRoutedWorkspacePort(request))
          .catch(() => false)
          .then((opened) => opened || showBrowserOpenFailure(null))
        return
      }
      const { repoId, worktreeId, executionHostId, tabId, providesInitialSurface } = request
      if (tabId && useAppStore.getState().activeWorktreeId === worktreeId) {
        useAppStore.getState().setActiveView('terminal')
        if (tabReveal.selectRevealedTabInWorktree(worktreeId, tabId)) {
          return
        }
      }
      const reveal = (activated = true) => {
        if (activated) {
          folder.reveal?.()
        }
        if (tabId) {
          tabReveal.selectRevealedTabInWorktree(worktreeId, tabId)
        }
      }
      if (parseWorkspaceKey(worktreeId)?.type === 'folder' || !repoId) {
        const activated = activateAndRevealWorkspace(worktreeId, {
          ...(executionHostId ? { executionHostId } : {}),
          ...(providesInitialSurface ? { providesInitialSurface } : {}),
          fromOwnerRouting: true
        })
        reveal(Boolean(activated))
        return
      }
      void worktreeRuntime
        .activateNotifiedWorktree(
          { ...request, type: 'activateWorktree', repoId },
          {
            isCurrent: folder.isCurrent,
            allowRuntimeEnvironment: Boolean(executionHostId?.startsWith('runtime:')),
            ...(executionHostId ? { executionHostId } : {}),
            fromOwnerRouting: true
          }
        )
        .then(() => reveal())
        .catch((error) => console.error('Failed to activate CLI-created worktree:', error))
    })
  )
}
