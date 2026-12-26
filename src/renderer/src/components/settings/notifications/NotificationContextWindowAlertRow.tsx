import { useId } from 'react'
import { Gauge } from 'lucide-react'
import { Label } from '../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { CONTEXT_WINDOW_ALERT_PERCENT_OPTIONS } from '../../../../../shared/notifications/context-window-alert'

const OFF_VALUE = 'off'

export function NotificationContextWindowAlertRow({
  percent,
  disabled,
  onChange
}: {
  percent: number | null
  disabled: boolean
  onChange: (percent: number | null) => void
}): React.JSX.Element {
  const t = useTranslate()
  const labelId = useId()
  const options: readonly number[] = CONTEXT_WINDOW_ALERT_PERCENT_OPTIONS
  // A hand-edited value outside the list still shows as itself.
  const values = percent === null || options.includes(percent) ? options : [...options, percent]
  return (
    <div data-settings-row="" className="flex items-center justify-between gap-4 py-2">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2">
          <Gauge className="size-4" />
          <Label id={labelId}>
            {t('settings.notifications.contextWindowAlert.label', 'Context window nearly full')}
          </Label>
        </div>
        <p className="text-xs text-muted-foreground">
          {t(
            'settings.notifications.contextWindowAlert.description',
            'Alert once when a chat’s context use reaches this share. Only for agents that report it.'
          )}
        </p>
      </div>
      <Select
        value={percent === null ? OFF_VALUE : String(percent)}
        disabled={disabled}
        onValueChange={(value) => onChange(value === OFF_VALUE ? null : Number(value))}
      >
        <SelectTrigger className="w-24" size="sm" aria-labelledby={labelId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem value={OFF_VALUE}>
            {t('settings.notifications.contextWindowAlert.off', 'Off')}
          </SelectItem>
          {values.map((value) => (
            <SelectItem key={value} value={String(value)}>
              {`${value}%`}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
