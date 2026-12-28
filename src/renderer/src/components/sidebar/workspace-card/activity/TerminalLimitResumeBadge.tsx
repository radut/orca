// A terminal agent stopped on a usage limit that Orca resumes at a reset: when, on which account,
// and a person's say over it.
import React, { useMemo } from 'react'
import { useAppStore } from '@/store/index'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  resolveStructuredAgentSessionOwner,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import { formatUsageLimitResetClock } from '../../../../../../shared/agent-session/failures/agent-session-usage-limit'
import { actOnTerminalLimitResume, useTerminalLimitResume } from './terminal-limit-resume-reads'

export function TerminalLimitResumeBadge({
  agent,
  now,
  highlighted
}: {
  agent: DashboardAgentRow
  now: number
  highlighted: boolean
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const failed = agent.state === 'done' && agent.entry.mainAgent?.outcome === 'failure'
  const owner = useAppStore((state) =>
    failed ? resolveStructuredAgentSessionOwner(state, agent.tab.worktreeId) : null
  )
  const target = useMemo(() => structuredAgentSessionTargetForHost(owner), [owner])
  const resume = useTerminalLimitResume(
    target,
    agent.paneKey,
    failed && agent.rowSource !== 'subagent' ? agent.entry.stateStartedAt : null
  )
  if (!resume || !target) {
    return null
  }
  const time = formatUsageLimitResetClock(resume.resumeAt, now, locale, { short: true })
  const label = resume.cancelled
    ? t('terminal.limitResume.wontResume', "Won't resume")
    : t('terminal.limitResume.resumesShort', 'Resumes {{time}}', { time })
  const detail = resume.accountLabel
    ? t('terminal.limitResume.resumesAtOn', 'Resumes at {{time}} on {{account}}', {
        time,
        account: resume.accountLabel
      })
    : t('terminal.limitResume.resumesAt', 'Resumes at {{time}}', { time })
  const act = (action: 'terminal.cancelLimitResume' | 'terminal.resumeLimitNow') =>
    void actOnTerminalLimitResume(target, action, agent.paneKey).catch((error: unknown) =>
      console.warn('[terminal] usage-limit resume action failed', error)
    )
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'shrink-0 truncate rounded-sm text-3xs tabular-nums hover:text-foreground',
            highlighted ? 'text-foreground/80' : 'text-muted-foreground'
          )}
          title={resume.cancelled ? undefined : detail}
          onClick={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {label}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem onSelect={() => act('terminal.resumeLimitNow')}>
          {t('terminal.limitResume.resumeNow', 'Resume now')}
        </DropdownMenuItem>
        {!resume.cancelled && (
          <DropdownMenuItem onSelect={() => act('terminal.cancelLimitResume')}>
            {t('terminal.limitResume.cancel', "Don't resume at {{time}}", { time })}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
