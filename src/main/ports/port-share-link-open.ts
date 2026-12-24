// Which paired server or shared agent's host a port share link names, by its E2EE host key.
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { getPreferredPairedRuntimeConnection } from '../../shared/remote-runtime/host-catalog/runtime-environments'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  listSharedHostEnvironments,
  sharedHostsReady
} from '../../shared/remote-runtime/pairing/shared-host-keys'
import type { PortShareLink } from '../../shared/workspace/ports/port-share-link'
import { runtimeHostKeyFingerprint } from '../ipc/runtime-environments/catalog/runtime-environment-host-key'

/** The host's environment id here, or null when this computer is neither paired with it nor shared it. */
export async function resolvePortShareEnvironment(link: PortShareLink): Promise<string | null> {
  await sharedHostsReady()
  const environments = [
    ...(await listEnvironments(getAppEnvironment().getPath('userData'))),
    ...listSharedHostEnvironments()
  ]
  const match = environments.find((environment) => {
    const key = getPreferredPairedRuntimeConnection(environment).hostPublicKeyB64
    return Boolean(key) && runtimeHostKeyFingerprint(key) === link.hostKeyFingerprint
  })
  return match?.id ?? null
}
