import { useContext, useState } from 'react'
import { ArrowRightLeft } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { WorkerDockRowView } from './WorkerDockRow'
import { WorkerDockMoveContext, type WorkerDockMoveTarget } from './worker-dock-move'

/** A running worker's "Move to…": another paired computer, or this one. */
export function WorkerDockMoveMenu({ row, pending }: { row: WorkerDockRowView; pending: boolean }) {
  const t = useTranslate()
  const mover = useContext(WorkerDockMoveContext)
  const [targets, setTargets] = useState<WorkerDockMoveTarget[] | null>(null)
  if (!mover) {
    return null
  }
  const label = t(
    'components.native-chat.workerDock.moveName',
    'Move {{name}} to another computer',
    {
      name: row.name
    }
  )
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) {
          setTargets(null)
          void mover.loadTargets().then(setTargets, () => setTargets([]))
        }
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost-on-accent-inset"
          size="icon-xs"
          className="size-5 [@media(pointer:coarse)]:size-7"
          aria-label={label}
          disabled={pending}
        >
          <ArrowRightLeft className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          {t('components.native-chat.workerDock.moveTo', 'Move to…')}
        </DropdownMenuLabel>
        {targets === null ? (
          <DropdownMenuItem disabled>
            {t('components.native-chat.workerDock.moveLoading', 'Loading computers…')}
          </DropdownMenuItem>
        ) : targets.length === 0 ? (
          <DropdownMenuItem disabled>
            {t('components.native-chat.workerDock.moveNoTargets', 'No other computer is paired')}
          </DropdownMenuItem>
        ) : (
          targets.map((target) => (
            <DropdownMenuItem key={target.id} onSelect={() => mover.move(row, target)}>
              {target.name ?? t('components.native-chat.workerDock.moveHere', 'This computer')}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
