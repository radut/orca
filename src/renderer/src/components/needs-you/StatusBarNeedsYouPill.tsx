import React from 'react'
import { BellRing } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { withShortcutHint } from '@/lib/keyboard/with-shortcut-hint'
import { openNextNeedsYou } from './next-needs-you'
import { useNeedsYouCount } from './use-needs-you-count'

/** How many things wait on you; each click opens the next one, oldest first. Hidden when nothing waits. */
export function StatusBarNeedsYouPill(): React.JSX.Element | null {
  const t = useTranslate()
  const count = useNeedsYouCount()
  const shortcut = useShortcutLabel('needsYou.next')
  if (count === 0) {
    return null
  }
  const label = t('needsYou.pill.label', '{{count}} waiting on you', { count })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={() => void openNextNeedsYou()}
          className="inline-flex h-[18px] shrink-0 cursor-pointer items-center gap-1 rounded-full bg-foreground/[0.06] px-1.5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <BellRing className="size-3 text-status-warning-text" />
          <span className="text-2xs tabular-nums text-foreground">{count}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={6}>
        {withShortcutHint(t('needsYou.next.title', 'Next that needs you'), shortcut)}
      </TooltipContent>
    </Tooltip>
  )
}
