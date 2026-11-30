import type { HostJob } from '../../../../shared/orchestration/hosts/host-job-contract'
import type { FleetHostJob } from '../../../../shared/orchestration/fleet-dashboard/fleet-dashboard-contract'

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/
const SECRET_LOOKING = /[=:@]|:\/\/|[A-Za-z0-9_+/-]{20,}/

/** The program and its first plain argument: command lines can carry inline secrets (VAR=…,
 *  headers, URLs with credentials), and the snapshot reaches the phone. */
export function redactJobCommand(command: string): string {
  const words = command
    .trim()
    .split(/\s+/)
    .filter((word) => !ENV_ASSIGNMENT.test(word))
  const [program, first] = words
  if (!program) {
    return ''
  }
  const shown =
    first && !first.startsWith('-') && !SECRET_LOOKING.test(first) ? [program, first] : [program]
  return shown.length < words.length ? `${shown.join(' ')} …` : shown.join(' ')
}

export function fleetJobView(job: HostJob): FleetHostJob {
  return {
    jobId: job.jobId,
    command: redactJobCommand(job.command),
    state: job.state,
    createdAt: job.createdAt
  }
}
