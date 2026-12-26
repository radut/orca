import { UserRound } from 'lucide-react-native'
import { PROJECT_AGENT_ACCOUNT_PIN_RUNTIME_CAPABILITY } from '../../../../src/shared/remote-runtime/protocol/account-runtime-capabilities'
import type { ActionSheetAction } from '../../components/sheets/ActionSheetModal'
import type { useMobileTranslation } from '../../i18n/use-mobile-translation'

/** The workspace sheet's Account row: the desktop's own rows only, since a server row's account
 *  lives on that server. */
export function workspaceAccountMenuActions(args: {
  onServer: boolean
  hostCapabilities: readonly string[]
  t: ReturnType<typeof useMobileTranslation>
  onPress: () => void
}): ActionSheetAction[] {
  if (
    args.onServer ||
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
      onPress: args.onPress
    }
  ]
}
