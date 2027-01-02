// New bot: where its automations' runs go while this computer's worker fleet is on.
import { Server } from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import { runsOnChoiceOf, type AutomationRunsOn } from '#shared/automations/automation-runs-on'
import { runsOnChoiceLabel } from '../../automations/authoring/AutomationRunsOnField'
import { useRunsOnChoices } from '../../automations/authoring/use-runs-on-choices'

const HERE = 'here'

/** Null without a fleet: the choice is this computer's, so a bot made on a paired server has none. */
export function NewBotRunsOnPicker({
  value,
  onChange,
  disabled
}: {
  value: AutomationRunsOn | null
  onChange: (next: AutomationRunsOn | null) => void
  disabled?: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const choices = useRunsOnChoices()
  if (!choices) {
    return null
  }
  const current = runsOnChoiceOf(choices, value)
  const title = t('bots.settingsView.runsOn.title', 'Runs on')
  return (
    <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
      <Server className="size-3.5 shrink-0" aria-hidden />
      <span>{title}</span>
      <Select
        value={current.on ?? HERE}
        disabled={disabled}
        onValueChange={(on) => onChange(on === HERE ? null : { on })}
      >
        <SelectTrigger size="xs" aria-label={title}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.on ?? HERE} value={choice.on ?? HERE}>
              {runsOnChoiceLabel(choice, t)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
