import { AgentCliUpdateFailedDialogHost } from '../../components/agent-cli-update/AgentCliUpdateFailedDialogHost'
import { AgentHookNotices } from '../../components/agent-hooks/AgentHookNotices'
import { BringChangesInDialogHost } from '../../components/sidebar/workspace-actions/bring-changes-in/BringChangesInDialogHost'

/** Dialogs and notices that open from anywhere, each owning its own open state. */
export function AppDialogHosts(): React.JSX.Element {
  return (
    <>
      <AgentCliUpdateFailedDialogHost />
      <AgentHookNotices />
      <BringChangesInDialogHost />
    </>
  )
}
