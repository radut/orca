import { defineMethod } from '../../core'
import { hostIncarnationField } from '../../../hosts/runtime-status-fleet'
import { readHostResources } from '../../../hosts/host-resources'
import {
  runtimeGatewayPaused,
  runtimeWakeHolds
} from '../../../orchestration/federation/wake/runtime-host-wake-freeze'
import { getRemoteServerUpdaterSnapshot } from '../../../hosts/management/remote-server-updater'
import { getPublishedHostDescriptor } from '../../../hosts/platform-probe/host-descriptor'
import { StatusGetParams } from '../../../../../shared/rpc-contract/host-management/status-params'
import { readHostMachineWithin } from '../../../hosts/platform-probe/runtime-host-machine'
import { MACHINE_NAME_PUBLISH_WAIT_MS } from '../../../hosts/platform-probe/runtime-machine-name'
import { ensureBundledMobileWebBundleCheckedAsync } from '../mobile-delivery/bundled-mobile-web-bundle'
import { warmGitBashAvailabilityWithin } from '../../../../pty/shell-startup/git-bash'
import { sessionTabsHideAllAgentSessions } from '../session-tabs/session-tab-agent-status-projection'
import { isWorkerFleetOn } from '../../../orchestration/federation/worker-fleet-switch'
import { readOwnComputerUse } from '../../../hosts/host-computer-use'

export const STATUS_METHODS = [
  defineMethod({
    name: 'status.get',
    permission: 'workspace',
    params: StatusGetParams,
    handler: async (
      params,
      { runtime, pairedDeviceId, clientKind, clientCapabilities, authenticatedCallerFingerprint }
    ) => {
      // Why: a liveness probe needs only an answer; the full status is ~12 KB on every idle probe.
      if (params.probe === true) {
        return {
          runtimeId: runtime.getRuntimeId(),
          graphStatus: runtime.getGraphStatus(),
          ...hostIncarnationField()
        }
      }
      // Why: the status bar polls host usage; it needs ~100 bytes, not the full status.
      if (params.resources === true) {
        const hostResources = await Promise.resolve()
          .then(() => readHostResources(runtime.readWorktreeRoot()))
          .catch(() => null)
        return {
          machineName: runtime.readMachineName(),
          ...(hostResources ? { hostResources } : {})
        }
      }
      // Bound friendly-name waiting below the CLI status timeout; slow lookup falls back to hostname, never host-down.
      // Hardware shares that bound; a slow first probe omits hostMachine until a later read.
      const [, hostMachine, , , hostResources] = await Promise.all([
        runtime.machineNameReady(),
        readHostMachineWithin(MACHINE_NAME_PUBLISH_WAIT_MS),
        ensureBundledMobileWebBundleCheckedAsync(),
        warmGitBashAvailabilityWithin(MACHINE_NAME_PUBLISH_WAIT_MS),
        // What placement may give new work here (arch §8.9); a failed read leaves it out.
        Promise.resolve()
          .then(() => readHostResources(runtime.readWorktreeRoot()))
          .catch(() => null)
      ])
      const snapshot = await getRemoteServerUpdaterSnapshot(runtime.getRuntimeId())
      const hostDescriptor = getPublishedHostDescriptor(runtime.getRuntimeId())
      // What a coordinator may require of this host; only said while the worker fleet is on.
      const hostComputerUse = isWorkerFleetOn(runtime)
        ? await readOwnComputerUse(() => runtime.requireStore().getSettings())
        : null
      return {
        ...runtime.getStatus(),
        ...hostIncarnationField(),
        ...(hostDescriptor ? { hostDescriptor } : {}),
        ...(hostMachine ? { hostMachine } : {}),
        ...(hostResources ? { hostResources } : {}),
        ...(hostComputerUse ? { hostComputerUse } : {}),
        ...(pairedDeviceId ? { pairedDeviceId } : {}),
        // A phone holding a desktop pairing link sees no chats; this tells it why.
        ...(sessionTabsHideAllAgentSessions(clientKind, clientCapabilities)
          ? { agentSessionsHidden: true }
          : {}),
        ...wakeHoldsField(runtime, authenticatedCallerFingerprint),
        // relayPaused: its name before the rename, for coordinators still on that build.
        ...(runtimeGatewayPaused(runtime) ? { gatewayPaused: true, relayPaused: true } : {}),
        appVersion: snapshot.appVersion,
        remoteUpdateSupport: snapshot.support
      }
    }
  })
]

/** Work this host froze after a sleep, for its homes to answer; absent when none is held. */
function wakeHoldsField(
  runtime: Parameters<typeof runtimeWakeHolds>[0],
  caller: string | undefined
) {
  const wakeHolds = runtimeWakeHolds(runtime, caller)
  return wakeHolds.length > 0 ? { wakeHolds } : {}
}
