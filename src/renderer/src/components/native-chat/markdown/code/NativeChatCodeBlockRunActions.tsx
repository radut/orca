// @protected-copy: preserve code controls used by approval prompts.
import React from 'react'
import { Ellipsis, Play } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'

const ACTION_BUTTON =
  'flex size-6 shrink-0 items-center justify-center rounded-md text-chat-foreground-faint transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50'

export function NativeChatCodeRunButton({
  running,
  onRun
}: {
  running: boolean
  onRun: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.runInTerminal', 'Run')
  return (
    <button
      type="button"
      onClick={onRun}
      disabled={running}
      aria-label={label}
      title={label}
      className={ACTION_BUTTON}
    >
      <Play className="size-3.5" />
    </button>
  )
}

/** Play on a host whose Orca can't run blocks yet: says where to update instead of hiding. */
export function NativeChatCodeRunUpdateButton({ host }: { host: string }): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.runUpdateHost', 'Update Orca on {{host}} to run this', {
    host
  })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* aria-disabled, not disabled: a disabled button gets no hover, so its reason never shows. */}
        <button
          type="button"
          aria-disabled
          aria-label={label}
          className={`${ACTION_BUTTON} opacity-50`}
        >
          <Play className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** An unlabeled block that reads like commands: running it is a menu choice, never its Play,
 *  so output or prose can't run on a stray click. */
export function NativeChatCodeRunAsShellMenu({
  running,
  onRun
}: {
  running: boolean
  onRun: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('components.native-chat.codeBlockMore', 'More actions')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={label} title={label} className={ACTION_BUTTON}>
          <Ellipsis className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={running} onSelect={onRun}>
          <Play className="size-3.5" />
          {t('components.native-chat.runAsShell', 'Run as shell')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
