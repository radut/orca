import { Link2, Pencil, Plus, Server } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'

export type FleetNewChoice = 'createCoordinator' | 'editCoordinator' | 'pairHost'

/** Fleet header "+ New…": create a coordinator in Kubernetes, or pair any host by its link. */
export function FleetNewMenu({
  canEditSelected,
  onChoose
}: {
  canEditSelected: boolean
  onChoose: (choice: FleetNewChoice) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="xs">
          <Plus />
          {t('fleet.new.button', 'New…')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuItem onSelect={() => onChoose('createCoordinator')}>
          <Server />
          {t('fleet.new.createCoordinator', 'Create coordinator…')}
        </DropdownMenuItem>
        {canEditSelected ? (
          <DropdownMenuItem onSelect={() => onChoose('editCoordinator')}>
            <Pencil />
            {t('fleet.new.editCoordinator', 'Edit this coordinator in Kubernetes…')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => onChoose('pairHost')}>
          <Link2 />
          {t('fleet.new.pairHost', 'Pair a host…')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
