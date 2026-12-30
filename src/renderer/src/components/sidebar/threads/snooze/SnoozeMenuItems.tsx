import { useState, type ComponentType, type ReactNode } from 'react'
import { captureThreadMenuTarget } from '../unified/thread-menu-target'
import { useTranslate } from '@/i18n/use-translate'
import { requestCustomSnooze } from './custom-snooze-request'
import { customSnoozeLabel, limitResetSnoozeUntil, snoozeChoices } from './snooze-presets'
import type { SidebarThread } from '../thread-record'
import { useChatUsageLimitResetAt } from '../unified/use-chat-usage-limit'

/** The choices of every snooze menu. */
export function SnoozeMenuItems({
  Item,
  Separator,
  Shortcut,
  thread,
  target,
  title,
  onSnooze
}: {
  Item: ComponentType<{ onSelect?: () => void; children: ReactNode }>
  Separator: ComponentType
  Shortcut?: ComponentType<{
    'aria-hidden'?: boolean
    className?: string
    children: ReactNode
  }>
  thread: Pick<SidebarThread, 'paneKey' | 'worktree' | 'repo'>
  target?: ReturnType<typeof captureThreadMenuTarget> | null
  /** The thread's. */
  title: string
  onSnooze: (until: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  const resetAt = useChatUsageLimitResetAt(thread)
  const [{ opened, guard, snooze }] = useState(() => ({
    opened: new Date(),
    guard: target ?? captureThreadMenuTarget(thread.paneKey),
    snooze: onSnooze
  }))
  const choose = (until: number | null) => {
    if (until !== null) {
      guard.snooze(() => snooze(until))
    }
  }
  const enterHint = Shortcut ? (
    <Shortcut aria-hidden className="opacity-0 [[data-highlighted]>&]:opacity-100">
      ↵
    </Shortcut>
  ) : null
  const limitUntil = limitResetSnoozeUntil(resetAt, opened.getTime())
  return (
    <>
      {limitUntil !== null ? (
        <Item onSelect={() => choose(limitResetSnoozeUntil(resetAt, Date.now()))}>
          <span className="truncate">
            {t('threads.snooze.untilLimitReset', 'Until the limit resets ({{time}})', {
              time: customSnoozeLabel(resetAt ?? limitUntil, opened.getTime())
            })}
          </span>
          {enterHint}
        </Item>
      ) : null}
      {snoozeChoices(opened, t).map(({ label, until }) => (
        <Item key={label} onSelect={() => choose(until(new Date()))}>
          <span className="truncate">{label}</span>
          {enterHint}
        </Item>
      ))}
      <Separator />
      <Item onSelect={() => void requestCustomSnooze(title).then(choose)}>
        <span className="truncate">{t('threads.snooze.pick', 'Pick a time…')}</span>
        {enterHint}
      </Item>
    </>
  )
}
