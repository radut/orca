import { Building2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsRow } from './SettingsFormControls'

/** A feature this device's managed policy turns off; nothing here can turn it back on. */
export function ManagedByOrganizationRow({
  id,
  description
}: {
  id?: string
  description: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsRow
      id={id}
      label={
        <span className="inline-flex items-center gap-1.5">
          <Building2 className="size-3.5 text-muted-foreground" aria-hidden />
          {t('settings.managedPolicy.label', 'Managed by your organization')}
        </span>
      }
      description={description}
      control={null}
    />
  )
}
