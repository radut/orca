import { createHmac, timingSafeEqual } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BootstrapPairing } from '../../../../../shared/remote-runtime/pairing/bootstrap-pairing-link'
import type { DeviceEntry, TokenDeviceEntry } from './device-entry'
import { hashPairingToken } from './device-token-hash'

/** What a server answers a bootstrap with: its pairing key, proven with the link's token. */
export type BootstrapPairingAnswer = { v: 1; publicKeyB64: string; proof: string }

const PROOF_LABEL = 'orca-bootstrap-pairing-v1'

/** HMAC over the device id and the server key, under a key derived from the one-time token (the
 *  token itself is never sent before the encrypted sign-in). */
export function bootstrapPairingProof(
  token: string,
  deviceId: string,
  publicKeyB64: string
): string {
  const key = createHmac('sha256', token).update(PROOF_LABEL).digest()
  return createHmac('sha256', key).update(`${deviceId}\n${publicKeyB64}`).digest('base64url')
}

export function isValidBootstrapPairingProof(
  token: string,
  deviceId: string,
  answer: BootstrapPairingAnswer
): boolean {
  const expected = Buffer.from(bootstrapPairingProof(token, deviceId, answer.publicKeyB64))
  const actual = Buffer.from(answer.proof)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

/** The registry row a bootstrap becomes: a single-use runtime ticket that expires with the link. */
export function bootstrapDeviceEntry(pairing: BootstrapPairing, now: number): TokenDeviceEntry {
  return {
    deviceId: pairing.deviceId,
    token: pairing.token,
    tokenHash: hashPairingToken(pairing.token),
    name: 'Install link',
    scope: 'runtime',
    pairedAt: now,
    lastSeenAt: 0,
    ticket: true,
    pairingReach: 'network',
    offerExpiresAt: pairing.expiresAt,
    // Its own creator: no other offer request (`orca pair`, Share this computer) reuses or prunes it.
    createdByDeviceId: pairing.deviceId
  }
}

/** Answers only for a bootstrap row nobody has signed in with yet, before it expires. */
export function answerBootstrapPairing(
  row: DeviceEntry | null,
  token: string | undefined,
  publicKeyB64: string | null,
  now: number
): BootstrapPairingAnswer | null {
  if (
    !row ||
    !token ||
    !publicKeyB64 ||
    row.ticket !== true ||
    row.lastSeenAt !== 0 ||
    row.offerExpiresAt === undefined ||
    row.offerExpiresAt <= now
  ) {
    return null
  }
  return { v: 1, publicKeyB64, proof: bootstrapPairingProof(token, row.deviceId, publicKeyB64) }
}

const MARKER_FILE = 'pairing-bootstrap.json'

/** Bootstrap ids this home already adopted: one that is gone again was used or revoked, never re-added. */
export async function readAdoptedBootstraps(userDataPath: string): Promise<Set<string>> {
  let text: string
  try {
    text = await readFile(join(userDataPath, MARKER_FILE), 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return new Set()
    }
    throw error
  }
  const parsed: unknown = JSON.parse(text)
  const ids =
    parsed && typeof parsed === 'object' && 'adopted' in parsed && Array.isArray(parsed.adopted)
      ? parsed.adopted.filter((id): id is string => typeof id === 'string')
      : []
  return new Set(ids)
}

export async function writeAdoptedBootstraps(
  userDataPath: string,
  ids: ReadonlySet<string>
): Promise<void> {
  const path = join(userDataPath, MARKER_FILE)
  await writeFile(`${path}.next`, JSON.stringify({ adopted: [...ids] }), { mode: 0o600 })
  await rename(`${path}.next`, path)
}
