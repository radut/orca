import { restoreStructuredLaunchSurfaces } from '@/lib/agent-session/launch/structured-agent-session-launch-surface'
import { recoverStrandedEditorDrafts } from '@/components/editor/model-lifetime/retention/stranded-editor-draft-recovery'
import { followDoneParentReopen } from '@/runtime/workspace-status/done-parent-reopen'

/** Session-dependent restores that run once the session stores have hydrated. */
export function restoreAfterSessionHydration(): void {
  restoreStructuredLaunchSurfaces()
  recoverStrandedEditorDrafts()
  followDoneParentReopen()
}
