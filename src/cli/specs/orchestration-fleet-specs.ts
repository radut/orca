import type { CommandSpec } from '../discovery/command-spec'
import { ORCHESTRATION_SERVER_LEASE_COMMAND_SPECS } from './orchestration-server-lease-specs'
import { ORCHESTRATION_HOST_COMMAND_SPECS } from './orchestration-host-specs'
import { ORCHESTRATION_JOB_COMMAND_SPECS } from './orchestration-job-specs'
import { ORCHESTRATION_POOL_COMMAND_SPECS } from './orchestration-pool-specs'

/** The fleet's commands: server leases, hosts, jobs and pools. */
export const ORCHESTRATION_FLEET_COMMAND_SPECS: CommandSpec[] = [
  ...ORCHESTRATION_SERVER_LEASE_COMMAND_SPECS,
  ...ORCHESTRATION_HOST_COMMAND_SPECS,
  ...ORCHESTRATION_JOB_COMMAND_SPECS,
  ...ORCHESTRATION_POOL_COMMAND_SPECS
]
