// New bot: where its automations' runs go while the chosen computer's worker fleet is on.
import { useState } from 'react'
import {
  runsOnChoiceOf,
  type AutomationRunsOn
} from '../../../../src/shared/automations/automation-runs-on'
import { ListRow } from '../../components/list/ListGroup'
import { ActionSheetModal } from '../../components/sheets/ActionSheetModal'
import { runsOnLabel, useRunsOnChoices } from '../../fleet/mobile-runs-on'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'

/** The pick, its row and its sheet; none while the computer has no fleet. A pick made for another
 *  computer doesn't carry over, as the fleet is the computer's. */
export function useNewBotFleetHost(args: {
  client: RpcClient | null
  computerId: string | null
  visible: boolean
  busy: boolean
  onOpen: () => void
  onClose: () => void
}) {
  const t = useMobileTranslation()
  const choices = useRunsOnChoices(args.client)
  const [pick, setPick] = useState<{ computerId: string; runsOn: AutomationRunsOn | null }>()
  const { computerId } = args
  const runsOn = choices && pick?.computerId === computerId ? pick.runsOn : null
  if (!choices || !computerId) {
    return { runsOn: null, row: null, sheet: null }
  }
  const title = t('bots.new.fleetHost', 'Fleet host')
  return {
    runsOn,
    row: (
      <ListRow
        key="fleet-host"
        title={title}
        value={runsOnLabel(runsOnChoiceOf(choices, runsOn), t)}
        picker
        busy={args.busy}
        onPress={args.onOpen}
      />
    ),
    sheet: (
      <ActionSheetModal
        visible={args.visible}
        title={title}
        message={t('bots.new.fleetHostMessage', 'Where its automations’ runs go.')}
        onClose={args.onClose}
        actions={choices.map((choice) => ({
          id: choice.on ?? 'here',
          label: runsOnLabel(choice, t),
          checked: choice.on === (runsOn?.on ?? null),
          onPress: () => setPick({ computerId, runsOn: choice.on ? { on: choice.on } : null })
        }))}
      />
    )
  }
}
