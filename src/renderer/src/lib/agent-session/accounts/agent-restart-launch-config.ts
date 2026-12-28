import type { SleepingAgentLaunchConfig } from '../../../../../shared/agent-session/lifecycle/agent-session-resume'

/** A fresh session keeps the launch options, never the old conversation's pointers a later resume would follow. */
export function withoutResumePointers({
  ompResumeFilePath: _omp,
  forkParentSessionId: _fork,
  ...launchOptions
}: SleepingAgentLaunchConfig): SleepingAgentLaunchConfig {
  return launchOptions
}
