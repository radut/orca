import type { OrcaRuntimeService } from '../../orca-runtime'
import type { OrchestrationWorkerServer } from '../federation/environment-transport'
import type { HostPlacementPin } from '../db/hosts/host-placement-store'
import { OrchestrationError } from '../orchestration-error'
import {
  LOGIN_REPORTING_AGENTS,
  namedHostLoginRefusal
} from '../../../../shared/orchestration/hosts/host-agent-fit'
import { readHostLeaseStates } from './host-lease-states'
import { rememberPairing } from './relay/relay-git-mapping'
import { listRegisteredHosts } from './host-registry'
import { readLocalLogins } from './host-logins'

function refused(message: string): OrchestrationError {
  return new OrchestrationError('placement_refused', `${message} No effects were applied.`, {
    effectsApplied: false
  })
}

/**
 * The last check before a start is sent to a server, whatever chose it: the server must still be
 * the pairing a retried request was pinned to, must not have left the fleet, and (when named
 * directly for an agent that reports logins) must not share that login with another host.
 */
export async function checkStartTarget(
  runtime: OrcaRuntimeService,
  selector: string,
  options: { pin?: HostPlacementPin; agent?: string | null }
): Promise<OrchestrationWorkerServer> {
  const server = await runtime.parts.orchestration.resolveOrchestrationWorkerServer(selector)
  rememberPairing(server.environmentId, server.peerFingerprint)
  if (options.pin && options.pin.peerFingerprint !== server.peerFingerprint) {
    throw refused(
      `This request was placed on ${server.name} under an earlier pairing; check it there with \`orca orchestration request-show --on ${server.name}\` before starting it again with a new request.`
    )
  }
  if (readHostLeaseStates(runtime).get(server.environmentId) === 'left') {
    throw refused(
      `${server.name} has left the fleet; bring it back with server-back before starting work there.`
    )
  }
  const agent = options.agent
  if (agent && LOGIN_REPORTING_AGENTS.includes(agent)) {
    const [hosts, coordinatorLogins] = await Promise.all([
      listRegisteredHosts(runtime, { refresh: 'never', logins: true }),
      readLocalLogins()
    ])
    const host = hosts.find((h) => h.environmentId === server.environmentId)
    const why = host && namedHostLoginRefusal(host, agent, hosts, coordinatorLogins)
    if (why) {
      throw refused(`${server.name} ${why}; remove that login there or start on another host.`)
    }
  }
  return server
}
