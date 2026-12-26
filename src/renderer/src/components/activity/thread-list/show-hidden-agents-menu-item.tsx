import { Eye } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'

/** Brings back every chat and agent the user hid, on every device. */
export function ShowHiddenAgentsMenuItem(): React.JSX.Element {
  const t = useTranslate()
  const anyHidden = useAppStoreKey('hiddenAtByPaneKey', (hidden) => Object.keys(hidden).length > 0)
  return (
    <DropdownMenuItem onSelect={() => appStoreActions.showHiddenAgents()} disabled={!anyHidden}>
      <Eye className="size-3.5 text-muted-foreground" />
      <span>{t('threads.showHidden', 'Show hidden')}</span>
    </DropdownMenuItem>
  )
}
