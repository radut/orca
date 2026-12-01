/** The Fleet screen's methods, run on the coordinator the phone is paired with; spread into the
 *  execution-host routes. Its actions check for a person (the app or the paired phone) themselves. */
export const MOBILE_FLEET_RPC_METHODS = [
  'orchestration.fleetSnapshot',
  'orchestration.fleetEvents',
  'orchestration.fleetSubscribe',
  'orchestration.fleetRefresh',
  'orchestration.fleetHostDrain',
  'orchestration.fleetHostUndrain',
  'orchestration.fleetHostAway',
  'orchestration.fleetWorkerMove',
  'orchestration.fleetPoolSuspendIdle',
  // Budgets and limits: a person may loosen them, the CLI and agents only tighten.
  'orchestration.hostSet',
  'orchestration.poolSet',
  'orchestration.projectLimitSet',
  // Worker join: links and joined workers; pools without the chart download (no file on a phone).
  'orchestration.workerJoinLinkCreate',
  'orchestration.workerJoinLinkList',
  'orchestration.workerJoinLinkRevoke',
  'orchestration.joinedWorkerList',
  'orchestration.joinedWorkerRemove',
  'orchestration.joinablePoolCreate',
  'orchestration.joinablePoolList',
  'orchestration.joinablePoolDelete'
]
