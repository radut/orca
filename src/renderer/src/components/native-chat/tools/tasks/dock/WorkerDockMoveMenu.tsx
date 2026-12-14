import { useContext, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { HostCombobox, type HostComboboxOption } from '@/components/host-picker/HostCombobox'
import type { WorkerDockRowView } from './WorkerDockRow'
import { WorkerDockMoveContext, type WorkerDockMoveTarget } from './worker-dock-move'

/** A running worker's "Move to…": another paired computer, or this one, from a bounded list. */
export function WorkerDockMoveMenu({ row, pending }: { row: WorkerDockRowView; pending: boolean }) {
  const t = useTranslate()
  const mover = useContext(WorkerDockMoveContext)
  const [choices, setChoices] = useState<readonly WorkerDockMoveTarget[] | null>(null)
  if (!mover) {
    return null
  }
  const here = t('components.native-chat.workerDock.moveHere', 'This computer')
  const options: HostComboboxOption[] =
    choices === null
      ? [
          {
            id: '',
            label: t('components.native-chat.workerDock.moveLoading', 'Loading computers…'),
            disabled: true
          }
        ]
      : choices.length === 0
        ? [
            {
              id: '',
              label: t(
                'components.native-chat.workerDock.moveNoTargets',
                'No other computer is paired'
              ),
              disabled: true
            }
          ]
        : toOptions(choices, here)
  return (
    <HostCombobox
      value=""
      size="xs"
      disabled={pending}
      placeholder={t('components.native-chat.workerDock.moveTo', 'Move to…')}
      ariaLabel={t(
        'components.native-chat.workerDock.moveName',
        'Move {{name}} to another computer',
        { name: row.name }
      )}
      options={options}
      onOpenChange={(open) => {
        if (open) {
          setChoices(null)
          void mover.loadTargets().then(setChoices, () => setChoices([]))
        }
      }}
      onChange={(id) => {
        const chosen = choices?.find((choice) => choice.id === id)
        if (chosen) {
          mover.move(row, chosen)
        }
      }}
    />
  )
}

function toOptions(choices: readonly WorkerDockMoveTarget[], here: string): HostComboboxOption[] {
  return choices.map((choice) => ({ id: choice.id, label: choice.name ?? here }))
}
