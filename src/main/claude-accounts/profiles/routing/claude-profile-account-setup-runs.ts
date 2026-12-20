import type { ClaudeProfileDescriptor } from '../claude-profile-paths'
import type { ClaudeProfileSetupReport } from '../setup/claude-profile-setup'

/** One setup run per account at a time; callers during a run share it. */
export class ClaudeProfileAccountSetupRuns {
  /** Runs in flight by account id; removing an account waits for its run. */
  readonly inFlight = new Map<string, Promise<ClaudeProfileSetupReport>>()

  constructor(
    private readonly run: (profile: ClaudeProfileDescriptor) => Promise<ClaudeProfileSetupReport>
  ) {}

  start(profile: ClaudeProfileDescriptor): Promise<ClaudeProfileSetupReport> {
    const running = this.inFlight.get(profile.accountId)
    if (running) {
      return running
    }
    const run = this.run(profile).finally(() => this.inFlight.delete(profile.accountId))
    this.inFlight.set(profile.accountId, run)
    return run
  }
}
