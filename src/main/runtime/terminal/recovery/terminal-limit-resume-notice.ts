import { formatUsageLimitResetClock } from '../../../../shared/agent-session/failures/agent-session-usage-limit'
import { englishTranslate } from '../../../../shared/i18n/english-translate'
import type { TerminalLimitResume } from '../../../../shared/terminal/limit-resume/terminal-limit-resume'
import type { OwnerNotice } from '../../push/notifications/runtime-mobile-notification-controller'

type Translate = (key: string, fallback: string, values?: Record<string, unknown>) => string

/** The phone's word that a limited terminal agent resumes by itself; the desktop shows it on the row. */
export function terminalLimitResumeNotice(
  entry: TerminalLimitResume,
  worktreeId: string | undefined,
  now: number,
  translate: Translate = englishTranslate
): OwnerNotice {
  const time = formatUsageLimitResetClock(entry.resumeAt, now)
  return {
    id: `terminal-limit-resume:${entry.paneKey}:${entry.stoppedAt}`,
    title: translate('terminal.limitResume.noticeTitle', '{{agent}} hit its usage limit', {
      agent: entry.agentLabel ?? entry.provider
    }),
    body: entry.accountLabel
      ? translate('terminal.limitResume.resumesAtOn', 'Resumes at {{time}} on {{account}}', {
          time,
          account: entry.accountLabel
        })
      : translate('terminal.limitResume.resumesAt', 'Resumes at {{time}}', { time }),
    ...(worktreeId ? { worktreeId } : {}),
    paneKey: entry.paneKey,
    desktop: false
  }
}
