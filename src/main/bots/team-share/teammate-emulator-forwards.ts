// A workspace teammate streams the host's simulator as a paired desktop does: `emulator.attach`, then
// a forward of each port it answered. Their forward reaches only those ports, read live from the
// sessions their desktop attached to, so a stopped or switched simulator's ports close with it,
// and ports the owner shared as links, closed when the share ends.
import { eraseRpcMethods, type RpcMethod, type RpcStreamingMethod } from '../../runtime/rpc/core'
import { BrowserTunnelDestinationBlockedError } from '../../browser/network/tunnels/browser-network-tunnel-destination-policy'
import {
  connectPairedPortForwardTarget,
  createNetworkPortForwardMethods
} from '../../runtime/rpc/methods/workspace-ports/network-port-forward'
import { holdSharedPortConnection } from '../../ports/port-shares'

const [TEAMMATE_PORT_FORWARD] = eraseRpcMethods(
  createNetworkPortForwardMethods(({ runtime, pairedDeviceId }) => (target) => {
    if (!pairedDeviceId) {
      throw new BrowserTunnelDestinationBlockedError('not_shared')
    }
    if (runtime.parts.browser.emulatorPortsWatchedBy(pairedDeviceId).has(target.port)) {
      return connectPairedPortForwardTarget(target)
    }
    const shared = holdSharedPortConnection(target.port, () =>
      connectPairedPortForwardTarget(target)
    )
    if (!shared) {
      throw new BrowserTunnelDestinationBlockedError('not_shared')
    }
    return shared
  })
)

/** The method a teammate's call runs: their own port forward, else the method as admitted. */
export function withTeammateForwards(
  method: RpcMethod | RpcStreamingMethod
): RpcMethod | RpcStreamingMethod {
  return method.name === TEAMMATE_PORT_FORWARD.name ? TEAMMATE_PORT_FORWARD : method
}
