import { useState } from 'react'
import { CalendarClock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { NativeChatSendLaterDialog } from './NativeChatSendLaterDialog'
import {
  formatNativeChatSendLaterClock,
  nativeChatSendLaterChoices,
  nativeChatSendLaterTimeZone,
  type NativeChatSendLaterChoice
} from './native-chat-send-later-time'

function choiceLabel(choice: NativeChatSendLaterChoice, t: Translate): string {
  switch (choice.id) {
    case 'hour':
      return t('components.native-chat.sendLater.inOneHour', 'In 1 hour')
    case 'evening':
      return t('components.native-chat.sendLater.thisEvening', 'This evening')
    case 'tomorrow':
      return t('components.native-chat.sendLater.tomorrowMorning', 'Tomorrow morning')
  }
}

/** Beside Send: sends the draft at a chosen time instead of now. */
export function NativeChatSendLaterButton({
  disabled,
  onSendLater
}: {
  disabled?: boolean
  onSendLater: (at: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [choices, setChoices] = useState<NativeChatSendLaterChoice[]>([])
  const [picking, setPicking] = useState(false)
  const label = t('components.native-chat.sendLater.button', 'Send later')
  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          // Times are read when the menu opens, so "In 1 hour" is an hour from now.
          if (open) {
            setChoices(nativeChatSendLaterChoices(new Date()))
          }
        }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                disabled={disabled}
                data-native-chat-send-later=""
                className="pointer-coarse:size-11"
                onMouseDown={(event) => event.preventDefault()}
              >
                <CalendarClock className="size-4" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {label}
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent side="top" align="end" className="min-w-56">
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {choices.map((choice) => (
            <DropdownMenuItem key={choice.id} onSelect={() => onSendLater(choice.at)}>
              {choiceLabel(choice, t)}
              <span className="ml-auto pl-4 text-xs text-muted-foreground">
                {formatNativeChatSendLaterClock(choice.at)}
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setPicking(true)}>
            {t('components.native-chat.sendLater.pickTime', 'Pick date and time…')}
          </DropdownMenuItem>
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            {nativeChatSendLaterTimeZone()}
          </DropdownMenuLabel>
        </DropdownMenuContent>
      </DropdownMenu>
      <NativeChatSendLaterDialog
        open={picking}
        initialAt={choices.at(-1)?.at ?? 0}
        confirmLabel={t('components.native-chat.sendLater.schedule', 'Schedule')}
        onConfirm={(at) => {
          onSendLater(at)
          return null
        }}
        onClose={() => setPicking(false)}
      />
    </>
  )
}
