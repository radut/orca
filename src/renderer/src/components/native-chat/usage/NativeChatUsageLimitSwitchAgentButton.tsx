import { MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

/** Opens Hand off to agent with this chat, so it goes on with another agent while this one waits. */
export function UsageLimitSwitchAgentButton({
  onClick,
  disabled,
  preparing
}: {
  onClick: () => void
  disabled: boolean
  preparing: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.usageLimitActions.switchAgent', 'Switch agent…')
  const hint = preparing
    ? t('components.native-chat.usageLimitActions.handOffPreparing', 'Preparing hand off…')
    : t(
        'components.native-chat.usageLimitActions.switchAgentHint',
        'Continue this chat with another agent'
      )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="chat-tool"
          size="xs"
          aria-label={label}
          aria-description={hint}
          // A natively disabled button drops focus and can't show its tooltip.
          aria-disabled={disabled || undefined}
          aria-busy={preparing || undefined}
          onClick={disabled ? undefined : onClick}
        >
          <MessageSquarePlus className="size-3.5" />
          <span className="@max-[360px]:hidden">{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {hint}
      </TooltipContent>
    </Tooltip>
  )
}
