import { readFile } from 'node:fs/promises'
import { parseBootstrapPairingLink } from '../../shared/remote-runtime/pairing/bootstrap-pairing-link'
import type { OrcaRuntimeRpcServer } from '../runtime/rpc/server/runtime-rpc'
import {
  answerBootstrapPairing,
  bootstrapDeviceEntry,
  readAdoptedBootstraps,
  writeAdoptedBootstraps
} from '../runtime/rpc/server/pairing/bootstrap-pairing'
import { setBootstrapPairingResponder } from '../runtime/rpc/transports/websocket/bootstrap-pairing-endpoint'

/** File holding a bootstrap pairing link (a mounted Kubernetes Secret); unset = none. */
export const BOOTSTRAP_PAIRING_FILE_ENV = 'ORCA_PAIRING_BOOTSTRAP_FILE'
/** Where the used-bootstrap record lives; a home outside user data outlives a replica's restore. */
export const BOOTSTRAP_PAIRING_STATE_DIR_ENV = 'ORCA_PAIRING_BOOTSTRAP_STATE_DIR'

type BootstrapRpc = Pick<OrcaRuntimeRpcServer, 'getDeviceRegistry' | 'getE2EEPublicKey'>

/**
 * A server installed with a pre-minted pairing link accepts exactly that one pairing: the link's id
 * and token become a single-use ticket on first start (never again once used, revoked or expired),
 * and the bootstrap path answers with this server's key until a client signs in with it.
 */
export async function startServeBootstrapPairing(
  rpc: BootstrapRpc,
  userDataPath: string | null,
  env: NodeJS.ProcessEnv = process.env,
  now: () => number = Date.now
): Promise<void> {
  const file = env[BOOTSTRAP_PAIRING_FILE_ENV]?.trim()
  if (!file) {
    return
  }
  const home =
    env[BOOTSTRAP_PAIRING_STATE_DIR_ENV]?.trim() ||
    userDataPath ||
    env.ORCA_USER_DATA_PATH?.trim() ||
    null
  const registry = rpc.getDeviceRegistry()
  if (!home || !registry) {
    console.warn('[serve] Bootstrap pairing skipped: no user data directory or device registry.')
    return
  }
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    console.warn(`[serve] Bootstrap pairing skipped: cannot read ${file} (${String(error)}).`)
    return
  }
  const pairing = parseBootstrapPairingLink(text)
  if (!pairing) {
    console.warn(`[serve] Bootstrap pairing skipped: ${file} holds no bootstrap pairing link.`)
    return
  }
  const adopted = await readAdoptedBootstraps(home)
  if (adopted.size > 0 && !adopted.has(pairing.deviceId)) {
    // Only the first start's link counts: a link set later (an upgrade) never adds a pairing.
    console.warn(
      '[serve] Bootstrap pairing skipped: this server already started with another link.'
    )
    return
  }
  if (!adopted.has(pairing.deviceId)) {
    if (pairing.expiresAt <= now()) {
      console.warn('[serve] Bootstrap pairing skipped: the link expired before first start.')
    } else {
      registry.adoptBootstrapDevice(bootstrapDeviceEntry(pairing, now()))
    }
    await writeAdoptedBootstraps(home, new Set([...adopted, pairing.deviceId]))
  }
  setBootstrapPairingResponder((deviceId) =>
    deviceId === pairing.deviceId
      ? answerBootstrapPairing(
          registry.getDevice(deviceId),
          pairing.token,
          rpc.getE2EEPublicKey(),
          now()
        )
      : null
  )
}
