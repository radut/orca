// A runtime's resume-at-reset for usage-limited terminal agents: its schedule and what it reads.
import { join } from 'node:path'
import { getAppEnvironment } from '../../../../shared/app-lifecycle/app-environment'
import { continuesAfterUsageLimit } from '../../../../shared/native-chat/settings/native-chat-usage-limit-auto-continue'
import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE } from '../../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import type { TerminalLimitResume } from '../../../../shared/terminal/limit-resume/terminal-limit-resume'
import type { RateLimitService } from '../../../rate-limits/service/rate-limit-service'
import { earliestOtherCoolingDownAccount } from '../../agent-session/installation/earliest-cooling-down-account'
import { getRuntimeDesktopSurface } from '../../construction/runtime-desktop-surface'
import type { OwnerNotice } from '../../push/notifications/runtime-mobile-notification-controller'
import { terminalLimitResumeAccountLabel } from './terminal-limit-resume-account'
import { terminalLimitResumeNotice } from './terminal-limit-resume-notice'
import type { TerminalLimitResumeDeps } from './terminal-limit-resume-plan'
import { TerminalLimitResumes, type TerminalLimitResumeFire } from './terminal-limit-resumes'

export type ResumeLimitedTerminal = (entry: TerminalLimitResume) => Promise<TerminalLimitResumeFire>

type Settings = ReturnType<RuntimeStore['getSettings']>

export type TerminalLimitResumeRuntimePorts = {
  settings: () => Settings | undefined
  rateLimits: () => Pick<
    RateLimitService,
    'cachedAccountUsage' | 'cachedAntigravityAccounts'
  > | null
  handleForPane: (paneKey: string) => string | null
  /** Types a prompt into the agent in `handle`; true once it went in. */
  sendPrompt: (handle: string, prompt: string, requestId: string) => Promise<boolean>
  setTimer: (run: () => void, delayMs: number) => { cancel: () => void }
  worktreeOfPane: (paneKey: string) => string | undefined
  changed: () => void
  notify: (notice: OwnerNotice, settings: Settings['notifications'] | undefined) => void
  fire: (entry: TerminalLimitResume) => Promise<TerminalLimitResumeFire>
}

export function createTerminalLimitResumeRuntime(ports: TerminalLimitResumeRuntimePorts): {
  schedule: TerminalLimitResumes
  deps: TerminalLimitResumeDeps
} {
  const schedule = new TerminalLimitResumes({
    filePath: () =>
      ports.settings()
        ? join(getAppEnvironment().getPath('userData'), 'terminal-limit-resumes.json')
        : null,
    now: Date.now,
    setTimer: ports.setTimer,
    fire: ports.fire,
    onChange: ports.changed,
    onScheduled: (entry) => {
      const surface = getRuntimeDesktopSurface()
      ports.notify(
        terminalLimitResumeNotice(
          entry,
          ports.worktreeOfPane(entry.paneKey),
          Date.now(),
          surface.translateNotification?.bind(surface)
        ),
        ports.settings()?.notifications
      )
    }
  })
  const deps: TerminalLimitResumeDeps = {
    schedule: () => schedule,
    continuesAfterLimit: () => continuesAfterUsageLimit(ports.settings()),
    earliestOtherReset: (provider, now) => {
      const settings = ports.settings()
      return settings
        ? earliestOtherCoolingDownAccount(provider, settings, now, ports.rateLimits())
        : undefined
    },
    accountLabel: (provider, accountId) =>
      terminalLimitResumeAccountLabel(
        provider,
        accountId,
        ports.settings() ?? {},
        ports.rateLimits()?.cachedAntigravityAccounts()
      ),
    sendContinue: async (paneKey) => {
      const handle = ports.handleForPane(paneKey)
      return (
        handle !== null &&
        (await ports.sendPrompt(
          handle,
          NATIVE_CHAT_USAGE_LIMIT_CONTINUE_MESSAGE,
          `limit-resume:${paneKey}:${Date.now()}`
        ))
      )
    }
  }
  return { schedule, deps }
}
