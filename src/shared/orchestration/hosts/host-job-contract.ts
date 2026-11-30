/** A command run in a terminal on a placed host: builds, tests and checks that need no agent. */
export type HostJobState = 'starting' | 'running' | 'exited' | 'failed' | 'lost'

export type HostJob = {
  jobId: string
  /** The host's environment ID, `local` for this coordinator. */
  environmentId: string
  hostName: string
  worktree: string
  command: string
  terminal: string | null
  state: HostJobState
  exitCode: number | null
  error: string | null
  createdAt: string
  endedAt: string | null
}

export type HostJobShow = {
  job: HostJob
  /** The terminal's last lines, when the host answered. */
  output: string[] | null
}
