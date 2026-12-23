import { UserRound } from 'lucide-react-native'
import { PROJECT_AGENT_ACCOUNT_PIN_RUNTIME_CAPABILITY } from '../../../../src/shared/remote-runtime/protocol/account-runtime-capabilities'
import { parseWslUncPath } from '../../../../src/shared/file-access/wsl-paths'
import type { ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import type { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'

/** The workspace sheet's Account row: the desktop's own local rows only, since a server row's account
 *  lives on that server and an SSH or WSL row signs in on its own machine. */
export function workspaceAccountMenuActions(
  row: Worktree,
  args: {
    onServer: boolean
    hostCapabilities: readonly string[]
    t: ReturnType<typeof useMobileTranslation>
    onChooseAccount: (row: Worktree) => void
  }
): ActionSheetAction[] {
  if (
    args.onServer ||
    row.hostId?.startsWith('ssh:') ||
    parseWslUncPath(row.path) ||
    !args.hostCapabilities.includes(PROJECT_AGENT_ACCOUNT_PIN_RUNTIME_CAPABILITY)
  ) {
    return []
  }
  return [
    {
      id: 'account',
      group: 'change',
      label: args.t('hostScreen.workspaceAccount.title', 'Account'),
      icon: UserRound,
      navigates: true,
      skipAutoClose: true,
      onPress: () => args.onChooseAccount(row)
    }
  ]
}
